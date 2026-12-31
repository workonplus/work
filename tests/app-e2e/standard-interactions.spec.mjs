import { test, expect } from '@playwright/test';
import { openNoteBlankMenu } from './helpers/note-blank-menu.mjs';
import { dragByName } from './helpers/grab-name.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
import { bootLibrary, libFolder, libDoc, openMove, movePicker, pickMove } from './helpers/library-folder-server.mjs';
import { expandLibraryTree, revealLibraryRow } from './helpers/library-tree.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { clickView, clickSheetSub} from './helpers/shell-navigation.mjs';
import { start as startFiles, openFiles, treeGo, enterRow, setFilesView } from './helpers/files-server.mjs';
import { touchDrag } from './helpers/touch-drag.mjs';
import { pinch } from './helpers/pinch.mjs';
import { boardFixture, nbNode, nbBox, nbCenter, nbBlank } from './helpers/note-board-fixture.mjs';
import { DOC_SCREENS, DOC_SPLITS } from './helpers/doc-view.mjs';
import { checkSplit } from './helpers/split-check.mjs';
import { screenFindLocator } from './helpers/screen-find.mjs';
import { noteTrash } from './helpers/note-trash.mjs';
import { plantsServer } from './helpers/plants-server.mjs'; // LIFE-L3: 생활 칸
import { photoPlant, cell, viewer, sheet, openPickFromViewer } from './helpers/photo-plant-server.mjs'; // PLANTPICK: 사진 [식물에 넣기] 판
import { wardrobeServer } from './helpers/wardrobe-server.mjs';
import { studyServer, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';
import { goalServer, GOAL_NOW, GOAL_FEATURES, U as goalId } from './helpers/goal-server.mjs'; // GOALS-TAB: 생활 › 준비
import { farSession } from './helpers/habit-view-fixture.mjs';
import { READ_CTX_SCREENS, shownMenuLabels } from './helpers/read-ctx-screens.mjs';
import { readFileSync } from 'node:fs';
import { visibleText } from './helpers/visible-text.mjs';
import { start as startNews, openNews } from './helpers/news-server.mjs';
// 끌기 가장자리 저절로 굴리기 폭(app/drag-edge-scroll.js EDGE). 그 파일은 .js(ESM)라 시험 실행기가 바로 불러오지 못해 글자에서 읽는다.
const EDGE = Number(readFileSync(new URL('../../app/drag-edge-scroll.js', import.meta.url), 'utf8').match(/export const EDGE = (\d+)/)[1]);
import { askBox, dragAsk, askTextSpot } from './helpers/confirm-drag.mjs';
import { treeEnter } from './helpers/tree-enter.mjs';
import { dragPastEdge } from './helpers/drag-edge.mjs';
import { phoneFolder } from './helpers/files-server.mjs';
import { openRowMenuOn, SEL_BAR_MENU } from './helpers/finger.mjs'; // S73-137: 손가락 기기는 줄 ⋯, 마우스 기기는 그 줄 우클릭(C11)
import { openNoteRowMenu, openNoteFolderMenu, enterNoteFolder } from './helpers/note-row-menu.mjs'; // C11: ⋯ 없는 기기는 줄 우클릭
// STD-기본동작(docs/design/standard-interactions.md): 윈도우 탐색기·구글 드라이브·노션에서 당연한 기본 동작을 화면마다 같은 시험으로 반복 확인한다.
// 기준표 항목 ID(K4·D4·S6·Z3…)를 시험 이름 앞에 붙인다. 새 목록·나무 화면이 생기면 아래 SCREENS 표에 한 줄 더한다.
// 이름은 모두 지어낸 것이다. 서버 쓰기는 없다(가짜 서버).

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const N = 6;

// ---------- 화면 열기(나무가 있는 화면) ----------
async function library(page, width, { first = '' } = {}) {
  const folders = Array.from({ length: N }, (_, i) => libFolder('f' + i, null, { name: (i === 0 && first) || '가상 폴더 ' + i, sort_order: 1024 * (i + 1) }));
  const r = await bootLibrary(page, width, { folders, items: [] });
  await page.locator('#libraryGroupBy').selectOption({ label: '폴더' });
  return { errors: r.errors, prefs: () => r.s.viewPrefs, tree: page.locator('#libraryFolderNav [role="tree"]'), main: '.ft-row .ft-main' };
}
async function notes(page, width, { first = '' } = {}) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const folders = Array.from({ length: N }, (_, i) => ({ id: U(100 + i), workspace_id: 'w', parent_id: null, name: (i === 0 && first) || '가상 폴더 ' + i, sort_order: 1024 * (i + 1), created_at: '2026-10-01T00:00:00Z' }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  return { errors, tree: page.locator('[data-nx-tree][role="tree"]'), main: '.ft-row .ft-main' };
}
async function photos(page, width, { first = '' } = {}) {
  const folders = Array.from({ length: N }, (_, i) => ({ id: 'S' + i, name: (i === 0 && first) || '가상 폴더 ' + i, parent_id: 'T' }));
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  await openHome(page);
  await installViewPrefsServer(page);
  await page.route(u => u.origin === SB && ['/rest/v1/app_diary_stars', '/rest/v1/app_photo_tags', '/rest/v1/app_photo_tag_items'].includes(u.pathname), r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true } });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'months') return r.fulfill({ json: { months: {}, total: 0 } });
    if (body.action === 'library') return r.fulfill({ json: { items: [], next_cursor: null, indexing: false } });
    if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '가상 카메라', count: 0, total: 0 }, folders: folders.map(f => ({ ...f, enabled: true, count: 0, total: 0 })), indexing: false } });
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
  await clickView(page, 'photos');
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
  return { errors, tree: page.locator('#photosRoot [data-photos-fx-tree][role="tree"]'), main: '.ft-row .ft-main' };
}
const SCREENS = [['자료실', library], ['노트', notes], ['사진', photos]];

// L2(UI-긴폴더이름 S70-19): PC 나무에서 … 로 잘린 폴더 이름은 마우스를 올리면 전체 이름이 보인다(이름 칸 title = 전체 이름).
// 공용 줄 app/folder-tree-ui.mjs ftFolderRowHtml 한 곳. 새 나무 화면이 생기면 LONG_SCREENS에 한 줄 더한다({tree, name 그 폴더 이름 칸}).
const LONG = '가상 "아주" 긴 폴더 & 이름 '.repeat(4) + '끝';
async function filesLong(page, width) {
  const { errors, server } = await startFiles(page, width);
  server.items.find(i => i.item_id === 'OD!1').name = LONG;
  await openFiles(page, width);
  const tree = page.locator('#filesRoot [data-fx-tree]');
  return { errors, name: tree.locator('[data-fx-fold="od:OD!1"] .ft-name') };
}
const longOf = open => async (page, width) => {
  const { errors, tree } = await open(page, width, { first: LONG });
  return { errors, name: tree.locator('.ft-row .ft-name').filter({ hasText: '끝' }).first() };
};
const LONG_SCREENS = [['자료실', longOf(library)], ['파일', filesLong], ['노트', longOf(notes)], ['사진', longOf(photos)]];
for (const [name, open] of LONG_SCREENS) test(`L2 ${name} PC 1280: 잘린 폴더 이름에 전체 이름(title)`, async ({ page }) => {
  const s = await open(page, 1280);
  await expect(s.name).toBeVisible();
  // 정말 … 로 잘려 보이는지(글자 폭 > 보이는 폭) 먼저 본다 — 안 잘리면 이 시험이 뜻이 없다.
  await expect.poll(() => s.name.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await expect(s.name).toHaveAttribute('title', LONG);
  expect(s.errors).toEqual([]);
});

// K4: 왼쪽 폴더 나무에서 ↑↓ = 보이는 앞·뒤 줄로 커서 이동(공용 app/folder-tree-press.mjs ftTreeArrow).
for (const [name, open] of SCREENS) test(`K4 ${name} PC 1280: 폴더 나무에서 ↑↓로 줄을 옮겨 다닌다`, async ({ page }) => {
  const { errors, tree, main } = await open(page, 1280);
  await expect(tree).toBeVisible();
  const rows = tree.locator(main);
  await expect.poll(() => rows.count()).toBeGreaterThan(3);
  const label = () => page.evaluate(() => document.activeElement?.textContent?.trim() || '');
  await rows.nth(1).focus();
  const first = await label();
  await page.keyboard.press('ArrowDown');
  const second = await label();
  expect(second).not.toBe(first);
  expect(await rows.nth(2).evaluate(el => el === document.activeElement)).toBe(true);
  await page.keyboard.press('ArrowUp');
  expect(await label()).toBe(first);
  // 나무 안에서 ↑↓는 페이지를 굴리지 않는다(기본 동작 막음).
  expect(errors).toEqual([]);
});

// Z3: 폰 360·412, PC 1280에서 화면이 옆으로 넘치지 않는다(가로 스크롤 없음).
for (const [name, open] of SCREENS) for (const width of [360, 412, 1280]) test(`Z3 ${name} ${width}: 가로로 넘치지 않는다`, async ({ page }) => {
  const { errors } = await open(page, width);
  await page.waitForTimeout(300);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

// LIFE-L3(요청 #4634): 생활 › 옷장·식물 그림 칸도 같은 가로 넘침 기준표(Z3, 폴드 접힘 344 포함). 폴더 나무가 없는 칸이라 나무 시험(K4 등)은 해당 없음 — 그 밖의 동작은 life-wardrobe·life-plants.spec.mjs가 지킨다.
const lifeOpen = (server, view, place = '') => async (page, width) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 860 });
  const srv = server(page); await openHome(page, { menuLayout: null, query: `?view=${view}${place}`, beforeLoad: srv.install });
  await expect(page.locator(`#${view}View :is([data-lw-new],[data-lo-rail])`)).toBeVisible(); await expect(page.locator(`#${view}View [data-lw-card]`).first()).toBeVisible();
  return { errors };
};
const LIFE_SCREENS = [['생활 › 옷장', lifeOpen(wardrobeServer, 'wardrobe', '&cloth=all')], ['생활 › 옷장 코디', lifeOpen(wardrobeServer, 'wardrobe')], ['생활 › 식물', lifeOpen(plantsServer, 'plants')]];
for (const [name, open] of LIFE_SCREENS) for (const width of [344, 412, 1280]) test(`Z3 ${name} ${width}: 가로로 넘치지 않는다`, async ({ page }) => {
  const { errors } = await open(page, width);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
});

// GOALS-TAB: 생활 › 준비도 같은 가로 넘침 기준표(Z3, 폴드 접힘 344 포함) — 목록과 한 장(자격시험 틀·취업 틀: 세 칸 단추·진도 줄·점수 표·지원한 곳).
// 그 밖의 동작(뒤로가기 한 겹씩·휴지통·저장)은 goal-tab.spec.mjs가 지킨다.
for (const width of [344, 412, 1280]) test(`Z3 생활 › 준비 ${width}: 목록과 한 장이 가로로 넘치지 않는다`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 860 });
  const srv = goalServer(page);
  await openHome(page, { menuLayout: null, query: '?view=goals', now: GOAL_NOW, features: GOAL_FEATURES, beforeLoad: async () => { await srv.install(); await farSession(page); } });
  const over = () => page.evaluate(() => Math.max(document.documentElement.scrollWidth - document.documentElement.clientWidth, ...[...document.querySelectorAll('#goalsView :is(.gl-box,.gl-list)')].map(e => e.scrollWidth - e.clientWidth)));
  await expect(page.locator('#goalsView [data-lw-card]').first()).toBeVisible();
  expect(await over()).toBeLessThanOrEqual(1);
  for (const n of [1, 2]) {
    await page.locator(`#goalsView [data-gl-open="${goalId(n)}"]`).click();
    await expect(page.locator('#goalsView [data-gl-sec="prog"]')).toBeVisible();
    expect(await over(), `목표 ${n}`).toBeLessThanOrEqual(1);
    if (width < 761) await page.locator('#goalsView [data-gl-back]').click();
  }
  expect(errors).toEqual([]);
});

// STUDY-TAB: 생활 › 공부도 같은 가로 넘침 기준표(Z3). 그 밖의 동작(뒤로가기·저장·녹음)은 study-tab.spec.mjs가 지킨다.
for (const width of [344, 412, 690, 1280]) test(`Z3 생활 › 공부 ${width}: 세 보기와 하루치가 가로로 넘치지 않는다`, async ({ page }) => {
  await page.setViewportSize({ width, height: 860 });
  const srv = studyServer(page), st = page.locator('#studyView .st');
  await openHome(page, { menuLayout: null, query: '?view=study&st=speak', now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: srv.install });
  const over = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await expect(st.locator('[data-st-kind]')).toHaveCount(5); expect(await over()).toBeLessThanOrEqual(1);
  await st.locator('[data-st-tab="history"]').click(); await st.locator('[data-st-go]').click();
  await expect(st.locator('.st-story')).toBeVisible(); expect(await over()).toBeLessThanOrEqual(1);
  await st.locator('[data-st-quit]').click(); await st.locator('[data-st-tab="ncs"]').click();
  await expect(st.locator('[data-st-area]')).toHaveCount(10); expect(await over()).toBeLessThanOrEqual(1);
  await st.locator('[data-st-go]').click(); await expect(st.locator('.st-title')).toBeVisible(); expect(await over()).toBeLessThanOrEqual(1);
});

// PLANTPICK(요청 #4187): 사진 크게 보기 위의 고르는 판 — Z3(폴드 접힘 344 포함), C8(바깥 누르기·Esc·뒤로가기 = 그 판만 닫힘, 아래 크게 보기는 그대로).
for (const width of [344, 412, 1280]) test(`Z3·C8 사진 › 식물에 넣기 판 ${width}: 가로로 넘치지 않고, 바깥·Esc·뒤로가기는 판만 닫는다`, async ({ page }) => {
  const { errors } = await photoPlant(page, { width, height: 860 });
  await cell(page, 'O1').click();
  for (const close of [() => page.mouse.click(5, 5), () => page.keyboard.press('Escape'), () => page.goBack()]) {
    await openPickFromViewer(page);
    const box = await sheet(page).evaluate(el => [document.documentElement.scrollWidth - document.documentElement.clientWidth, el.scrollWidth - el.clientWidth]);
    expect(Math.max(...box)).toBeLessThanOrEqual(1);
    await close(); await expect(sheet(page)).toHaveCount(0); await expect(viewer(page)).toBeVisible();
  }
  expect(errors).toEqual([]);
});

// Z3·Z1 글 보기 화면(S70-40b READ-글보기머리, 공용 .ds-doc-* 머리): 저장한 글 글 보기·읽을 거리 글 보기. 새 글 보기 화면이 생기면
// helpers/doc-view.mjs DOC_SCREENS에 한 줄 더한다. 머리 첫 줄은 고정 높이(--ds-compact-height)라 제목은 둘째 줄에서 줄바꿈(Z1 잘리지 않음).
for (const [name, open] of DOC_SCREENS) for (const width of [360, 412, 690, 1280]) test(`Z3 ${name} ${width}: 가로로 넘치지 않고 제목이 잘리지 않는다`, async ({ page }) => {
  test.setTimeout(60000);
  const { errors, detail } = await open(page, width);
  await page.waitForTimeout(300);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
  const title = detail.locator('.ds-doc-title');
  expect(await title.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)).toBe(true);
  expect(errors).toEqual([]);
});

// Z2 두 칸 글 보기 화면(S70-58 READ-두칸보기): 펼친 폴드 690·PC 1280에서 목록 | 글 경계를 끌어 폭이 바뀌고, 서버에 기억해 새로고침 뒤 같고, 두 번 누르면 기본.
// 새 '목록 | 글' 두 칸 화면이 생기면 helpers/doc-view.mjs DOC_SCREENS·DOC_SPLITS에 한 줄 더한다.
for (const [name, open] of DOC_SCREENS) for (const width of [690, 1280]) test(`Z2 ${name} ${width}: 목록 | 글 경계 끌기 → 서버 기억 → 새로고침 유지 → 두 번 누르면 기본`, async ({ page }) => {
  test.setTimeout(90000);
  const { errors, prefs } = await open(page, width);
  const s = DOC_SPLITS[name];
  await checkSplit(page, { ...s, share: s.share(width), server: prefs, reopen: () => s.ready(page) });
  expect(errors).toEqual([]);
});

// D4: 끄는 중 Esc = 취소(제자리, 저장 없음). 조직 보고 묶음 끌기(app/org-groups-drag.js).
const orgBase = `${appOrigin}/tests/app-e2e/suborganization-filters-canonical-fixture.html`;
test('D4 조직 1280: 조직을 끄는 중 Esc를 누르면 놓아도 옮겨지지 않는다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(orgBase + '?orgs=order');
  const heads = page.locator('.so-group-heading');
  await expect(heads.first()).toBeVisible();
  const before = await heads.allTextContents();
  const prefs = () => page.evaluate(() => JSON.stringify(window.__orgOrderPrefs?.org_order ?? null));
  const saved = await prefs();
  const grip = page.locator('#soOrganizationList .so-org-group[data-so-group="민자철도"] [data-so-grip="group"]');
  const target = page.locator('#soOrganizationList .so-org-group[data-so-group="철도"] .so-group-heading');
  const a = await grip.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 12, { steps: 3 });
  const b = await target.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 6, { steps: 8 });
  await expect(page.locator('#soOrganizationList')).toHaveClass(/is-dragging/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#soOrganizationList')).not.toHaveClass(/is-dragging/);
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await prefs()).toBe(saved);
  await expect(heads).toHaveText(before);
  expect(errors).toEqual([]);
});

// ---------- H. 머리 줄이 있는 목록(UI-머리눌러정렬, 사용자 11/24 15:47) ----------
// H1: 머리 칸(이름·바뀐 날·크기·종류)을 누르면 그 칸 오름차순 → 다시 누르면 내림차순. 지금 칸에 선 꺾쇠 그림(SVG)·aria-sort, Enter·Space로도.
// 폴더는 늘 위. 너비 손잡이를 눌러도 정렬되지 않는다. 정렬 고르기(오른쪽 위)와 같은 값. 서버(view_prefs.files_sort)에 기억해 다시 열어도 그대로.
// 폰(600 미만)은 머리 줄이 없는 두 줄 목록이라(예전 결정) 같은 값을 정렬 고르기로 바꾼다.
// 새 머리 줄 목록이 생기면 HEAD_SCREENS에 한 줄 더한다(전수 조사: docs/design/standard-interactions.md 9절).
async function filesList(page, width) {
  const prefs = await installViewPrefsServer(page);
  const { errors } = await startFiles(page, width);
  const open = async () => {
    await openFiles(page, width);
    const inside = page.locator('#filesRoot [data-fx-list] [data-fx-row="od:OD!11"]');
    // 다시 열 때는 마지막에 연 폴더(files_last)로 바로 열릴 수 있다.
    await page.waitForTimeout(400);
    if (!(await inside.isVisible())) {
      await treeGo(page, 'od');
      await enterRow(page, page.locator('#filesRoot [data-fx-list] [data-fx-row="od:OD!1"]'));
    }
    await expect(inside).toBeVisible();
  };
  await open();
  const list = page.locator('#filesRoot [data-fx-list]');
  return { errors, prefs, open, saved: () => prefs.value?.files_sort ?? null,
    names: () => list.locator('[data-fx-row] :is(.fx-name, .ft-name)').allTextContents(),
    head: key => list.locator(`.fx-head [data-head-sort="${key}"]`),
    select: page.locator('#filesRoot .fx-top [data-fx-sort]'),
    // 가짜 문서함: 폴더 '가짜 2026' + 메모(3KB, 9/20)·안내문(1.2MB, 10/5)·예산표(62KB, 10/6)
    order: { name: ['가짜 2026', '가짜 메모.txt', '가짜 안내문.pdf', '가짜 예산표.xlsx'], size: ['가짜 2026', '가짜 메모.txt', '가짜 예산표.xlsx', '가짜 안내문.pdf'],
      modified: ['가짜 2026', '가짜 메모.txt', '가짜 안내문.pdf', '가짜 예산표.xlsx'] } };
}
const HEAD_SCREENS = [['파일', filesList]];
const flip = list => [list[0], ...list.slice(1).reverse()];

for (const [name, open] of HEAD_SCREENS) test(`H1 ${name} PC 1280: 머리 칸 누르기 = 오름 → 다시 = 내림, 키보드·손잡이·정렬 고르기·다시 열어도 기억`, async ({ page }) => {
  test.setTimeout(120000);
  const s = await open(page, 1280);
  await expect.poll(s.names).toEqual(s.order.name);
  await expect(s.head('name').locator('xpath=..')).toHaveAttribute('aria-sort', 'ascending');
  for (const key of ['size', 'modified', 'name']) {
    const cell = s.head(key).locator('xpath=..');
    await s.head(key).click();
    await expect.poll(s.names).toEqual(s.order[key]);
    await expect(cell).toHaveAttribute('aria-sort', 'ascending');
    await expect(s.head(key).locator('svg[data-sort-mark="asc"]')).toHaveCount(1);
    await expect(s.select).toHaveValue(key + ':asc');
    await s.head(key).click();
    await expect.poll(s.names).toEqual(flip(s.order[key]));
    await expect(cell).toHaveAttribute('aria-sort', 'descending');
    await expect(s.head(key).locator('svg[data-sort-mark="desc"]')).toHaveCount(1);
    await expect(s.select).toHaveValue(key + ':desc');
    await expect(page.locator('#filesRoot [data-fx-list] .fx-head [aria-sort="none"]')).toHaveCount(3);
  }
  // 키보드: 머리 칸에 초점 → Enter = 그 칸 오름, Space = 반대. 다시 그린 뒤에도 초점은 그 칸.
  await s.head('size').focus();
  await page.keyboard.press('Enter');
  await expect.poll(s.names).toEqual(s.order.size);
  expect(await s.head('size').evaluate(el => el === document.activeElement)).toBe(true);
  await page.keyboard.press('Space');
  await expect.poll(s.names).toEqual(flip(s.order.size));
  // 너비 손잡이를 눌러도(움직이지 않고) 정렬은 그대로.
  const grip = page.locator('#filesRoot [data-fx-list] .fx-head [data-col-grip="day"]');
  const g = await grip.boundingBox();
  await page.mouse.click(g.x + g.width / 2, g.y + g.height / 2);
  await page.waitForTimeout(200);
  expect(await s.names()).toEqual(flip(s.order.size));
  // 정렬 고르기로 바꾸면 머리 칸도 같은 값(상태 주인 하나).
  await s.select.selectOption('modified:desc');
  await expect.poll(s.names).toEqual(flip(s.order.modified));
  await expect(s.head('modified').locator('xpath=..')).toHaveAttribute('aria-sort', 'descending');
  await expect.poll(s.saved).toEqual({ key: 'modified', dir: 'desc' });
  // 새로 열어도 기억(서버 값).
  await page.reload();
  await s.open();
  await expect.poll(s.names).toEqual(flip(s.order.modified));
  await expect(s.head('modified').locator('xpath=..')).toHaveAttribute('aria-sort', 'descending');
  await expect(s.select).toHaveValue('modified:desc');
  // 종류 칸도 누를 수 있다(크기 칸과 따로).
  await s.head('kind').click();
  await expect(s.head('kind').locator('xpath=..')).toHaveAttribute('aria-sort', 'ascending');
  await expect(s.head('size').locator('xpath=..')).toHaveAttribute('aria-sort', 'none');
  expect(s.errors).toEqual([]);
});

for (const [name, open] of HEAD_SCREENS) test(`H1 ${name} 폰 390: 머리 줄 없는 목록은 정렬 고르기로 오름·내림, 다시 열어도 기억`, async ({ page }) => {
  test.setTimeout(120000);
  const s = await open(page, 390);
  await expect(page.locator('#filesRoot .fx-head:visible')).toHaveCount(0);
  await expect.poll(s.names).toEqual(s.order.name);
  for (const key of ['size', 'modified', 'name']) {
    await s.select.selectOption(key + ':asc');
    await expect.poll(s.names).toEqual(s.order[key]);
    await s.select.selectOption(key + ':desc');
    await expect.poll(s.names).toEqual(flip(s.order[key]));
  }
  await s.select.selectOption('size:desc');
  await expect.poll(s.saved).toEqual({ key: 'size', dir: 'desc' });
  await page.reload();
  await s.open();
  await expect.poll(s.names).toEqual(flip(s.order.size));
  await expect(s.select).toHaveValue('size:desc');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
  expect(s.errors).toEqual([]);
});

// F1(S69-62, 사용자 11/24 18:16·18:18 "파일 옮기는 UI ... 다른 데서도" / "이쪽을 모델로 다 통일"): 폴더 고르기 = [파일] '옮길 곳' 창 하나.
// 자료실·노트·사진에서 폴더 ⋯ [옮기기]를 누르면 [파일]과 같은 모양의 창(제목 · 폴더 나무 · 아래 경로 + [새 폴더] + [여기에 옮기기])이 열리고,
// 줄을 누르면 고르기·펼치기만(쓰기 없음), [여기에 옮기기]로만 옮긴다(쓰기 한 번).
const PICK_SCREENS = [
  ['자료실', library, async (page, width) => {
    const menu = page.locator('#documentList details[data-lu-node="f:f0"] > summary [data-lu-node-menu], #libraryFolderNav [data-lu-nav="f0"]').first();
    if (width >= 761 && await page.locator('#libraryFolderNav [data-lu-nav="f0"]').count()) await page.locator('#libraryFolderNav [data-lu-nav="f0"]').click({ button: 'right' });
    else await menu.click();
    await page.locator('#luFolderMenu').getByRole('button', { name: '폴더로 옮기기…', exact: true }).click();
  }, req => req.url().includes('/rest/v1/app_library_folders') && req.method() === 'PATCH'],
  ['노트', notes, async page => {
    await openNoteFolderMenu(page, U(100)); // 요청 3979: ⋯가 없는 넓은 화면은 줄 우클릭(C11)
    await page.locator('#noteDocMenu').getByRole('button', { name: /옮기기/ }).first().click();
  }, req => req.url().includes('/rest/v1/app_note_folders') && req.method() === 'PATCH'],
  ['사진', photos, async page => {
    await openRowMenuOn(page.locator('#photosRoot .ft-row[data-photos-folder="S0"]').first(), '[data-photos-fx-more]'); // PCM5: 마우스 기기는 ⋯ 없이 줄 우클릭
    await page.locator('#photosFolderMenu').getByRole('button', { name: '폴더로 옮기기…' }).click();
  }, req => req.url().includes('/functions/v1/onedrive-photos') && /folder-move|move/.test(req.postData() || '')],
];
for (const [name, open, openMove, isWrite] of PICK_SCREENS) for (const width of [390, 1280]) test(`F1 ${name} ${width}: 폴더 옮기기 = [파일] '옮길 곳' 창 — 누르면 고르기·펼치기만, [여기에 옮기기]로만 옮김`, async ({ page }) => {
  const { errors } = await open(page, width);
  const writes = [];
  page.on('request', req => { if (isWrite(req)) writes.push(req.url()); });
  await openMove(page, width);
  const sheet = page.locator('dialog[data-fd-sheet][open]');
  await expect(sheet).toBeVisible();
  // [파일] 창과 같은 틀(같은 모양 파일·같은 부분).
  await expect(sheet).toHaveClass(/fx-dest/);
  await expect(sheet.locator('.fx-dest-h [data-fx-dest-close]')).toBeVisible();
  await expect(sheet.locator('.fx-dest-tree [data-fx-dest-pick]').first()).toBeVisible();
  await expect(sheet.locator('.fx-dest-f [data-fx-dest-go]')).toBeVisible();
  const target = sheet.locator('.fx-dest-tree [data-fx-dest-name="가상 폴더 2"]');
  await target.click();
  await expect(target).toHaveAttribute('aria-current', 'true');
  await expect(sheet.locator('.fx-dest-at')).toContainText('가상 폴더 2');
  await page.waitForTimeout(150);
  expect(writes).toEqual([]);
  const box = await sheet.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(900);
  await sheet.locator('[data-fx-dest-go]').click();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => writes.length).toBe(1);
  expect(errors.filter(e => !/500|failed|Failed/.test(e))).toEqual([]);
});

// T5(UI-폴더이름펼치기, 사용자 11/24 18:09): 그 자리 펼치는 폰 목록의 폴더 이름 누르기 = 펼치기·접기만(빈 폴더도 '빈 폴더' 한 줄, 주소 그대로),
// 들어가기는 ⋯ 첫 줄 [이 폴더로 들어가기]. 새 그 자리 펼치는 목록이 생기면 PRESS_SCREENS에 한 줄 더한다.
const EMPTY_OD = { source: 'od', item_id: 'OD!19', parent_id: 'OD!1', name: '가상 빈 폴더', is_folder: true, mime: null, size_bytes: null, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null };
async function libraryPress(page, width) {
  const { errors, prefs } = await library(page, width);
  const d = page.locator('#documentList details[data-lu-node="f:f0"]');
  return { errors, prefs, row: d.locator(':scope > summary'), press: () => d.locator(':scope > summary').click(), dbl: () => d.locator(':scope > summary').dblclick(), open: () => d.evaluate(x => x.open), empty: d.locator('.lu-node-empty'),
    more: d.locator(':scope > summary [data-lu-node-menu]'), panel: page.locator('#luFolderMenu') };
}
async function notesPress(page, width) {
  const { errors } = await notes(page, width);
  const row = page.locator(`#noteRows [data-nx-folder="${U(100)}"]`);
  return { errors, row: row.locator('.ft-main'), press: () => row.locator('.ft-main').click(), dbl: () => row.locator('.ft-main').dblclick(), open: async () => (await row.locator('.ft-main').getAttribute('aria-expanded')) === 'true',
    empty: page.locator(`#noteRows .ft-empty-row[data-ft-parent="${U(100)}"]`), more: page.locator(`#noteRows [data-nx-folder-more="${U(100)}"]`), panel: page.locator('#noteDocMenu') };
}
async function photosPress(page, width) {
  const { errors } = await photos(page, width);
  const main = page.locator('#photosRoot [data-photos-ftog="o:S0"]');
  return { errors, row: page.locator('#photosRoot [data-photos-folder="S0"] .ft-main').first(), press: () => main.click(), dbl: () => main.dblclick(), where: () => page.locator('#photosRoot [data-photos-fx-back]').count(), open: async () => (await main.getAttribute('aria-expanded')) === 'true',
    empty: page.locator('#photosRoot .ft-empty-row[data-ft-parent="o:S0"]'), more: page.locator('#photosRoot [data-photos-fx-more="S0"]'), panel: page.locator('#photosFolderMenu') };
}
async function filesPress(page, width) {
  const { errors, server } = await startFiles(page, width);
  server.items.push(structuredClone(EMPTY_OD));
  await openFiles(page, width);
  const tree = page.locator('#filesRoot [data-fx-tree]');
  await tree.locator('[data-fx-tog="od:OD!1"]').click();
  const main = tree.locator('[data-fx-tog="od:OD!19"]');
  await expect(main).toBeVisible();
  return { errors, row: tree.locator('[data-fx-fold="od:OD!19"] .ft-main'), press: () => main.click(), dbl: () => main.dblclick(), open: async () => (await main.getAttribute('aria-expanded')) === 'true',
    empty: tree.locator('.ft-empty-row[data-ft-parent="od:OD!19"]'), more: tree.locator('[data-fx-fold="od:OD!19"] [data-fx-tmenu]'), panel: page.locator('#rowMenu') };
}
// PCM5(C11): ⋯를 그리지 않은 줄(마우스 기기 — 좁은 창 포함)은 그 줄 우클릭이 같은 메뉴. ⋯가 있으면 ⋯.
const pressMore = async s => { if (await s.more.count()) await s.more.click(); else await s.row.click({ button: 'right' }); };
const PRESS_SCREENS = [['자료실', libraryPress], ['파일', filesPress], ['노트', notesPress], ['사진', photosPress]];
for (const [name, open] of PRESS_SCREENS) test(`T5 ${name} 폰 390: 폴더 이름 누르기 = 그 자리 펼치기·접기(빈 폴더 한 줄, 주소 그대로), 들어가기는 ⋯ 첫 줄`, async ({ page }) => {
  test.setTimeout(90000);
  const s = await open(page, 390);
  const url0 = page.url();
  await s.press();
  await expect.poll(s.open).toBe(true);
  await expect(s.empty).toContainText('이 폴더는 비어 있어요');
  expect(page.url()).toBe(url0);
  await s.press();
  await expect.poll(s.open).toBe(false);
  await expect(s.empty).toBeHidden();
  await pressMore(s);
  await expect(s.panel.locator('button').first()).toHaveText('이 폴더로 들어가기');
  expect(page.url()).toBe(url0);
  expect(s.errors).toEqual([]);
});

// T5 PC(S69-68 UI-오른쪽목록펼치기, 사용자 11/24 20:09 "여기서 노조를 클릭하면 노조가 펼쳐지는거야 거기로 들어가는게아니고 들어가는건 무조건 왼쪽에서 클릭했을 때"):
// PC 탐색기 오른쪽 목록의 폴더 줄 누르기 = 그 자리 펼치기·접기(안의 하위 폴더·파일이 들여 보임). 주소·위치 줄·왼쪽 나무(지금 폴더·펼침)는 그대로.
// 새 탐색기 화면이 생기면 RIGHT_SCREENS에 한 줄 더한다({press 오른쪽 폴더 줄, open 펼쳤나, inner 안 줄, here 위치 글자, treeOpen 왼쪽 나무에서 그 폴더가 보이나}).
async function filesRight(page, width = 1280) {
  const { errors } = await startFiles(page, width);
  await openFiles(page, width);
  await treeEnter(page.locator('#filesRoot [data-fx-tree] [data-fx-fold="od:OD!1"] .ft-main'));
  const row = page.locator('#filesRoot [data-fx-pane-i="0"] [data-fx-list] [data-fx-row="od:OD!10"]');
  await expect(row).toBeVisible();
  return { errors, press: () => row.click(), dbl: () => row.dblclick(), menu: () => row.click({ button: 'right' }), panel: page.locator('#rowMenu'), open: async () => (await row.getAttribute('aria-expanded')) === 'true',
    inner: page.locator('#filesRoot [data-fx-pane-i="0"] [data-fx-list] [data-fx-row="od:OD!14"]'), here: () => page.locator('#filesRoot [data-fx-crumb] .fx-crumb-now').textContent(),
    treeSub: page.locator('#filesRoot [data-fx-tree] [data-fx-fold="od:OD!14"], #filesRoot [data-fx-tree] .ft-row.ft-current [data-fx-go][data-fx-id="OD!10"]') };
}
async function libraryRight(page, width = 1280) {
  const folders = [libFolder('ra', null, { name: '가상 노조', sort_order: 1024 }), libFolder('rb', null, { name: '가상 회의', parent_id: 'ra', sort_order: 1024 }), libFolder('rc', null, { name: '가상 안건', parent_id: 'rb', sort_order: 1024 })];
  const { errors, s: st } = await bootLibrary(page, width, { folders, items: [{ document_id: 'd1', folder_id: 'rb' }], docs: [libDoc('d1', null)], group: '폴더', init: { viewPrefs: { library_two: false } } });
  await treeEnter(page.locator('#libraryFolderNav [data-lu-nav="ra"]'));
  const d = page.locator('#documentList details[data-lu-node="f:rb"]');
  await expect(d).toBeVisible();
  return { errors, prefs: () => st.viewPrefs, row: d.locator(':scope > summary'), press: () => d.locator(':scope > summary').click(), dbl: () => d.locator(':scope > summary').dblclick(), menu: () => d.locator(':scope > summary').click({ button: 'right' }), panel: page.locator('#luFolderMenu'), open: () => d.evaluate(x => x.open),
    inner: d.locator('[data-lu-document="d1"]'), here: () => page.locator('#libraryPath').textContent(),
    treeSub: page.locator('#libraryFolderNav [data-lu-nav="rc"], #libraryFolderNav .ft-current [data-lu-nav="rb"]') };
}
async function notesRight(page, width = 1280) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const f = (id, parent_id, name) => ({ id: U(id), workspace_id: 'w', parent_id, name, sort_order: 1024, created_at: '2026-10-01T00:00:00Z' });
  const folders = [f(301, null, '가상 노조'), f(302, U(301), '가상 회의'), f(303, U(302), '가상 안건')];
  const note = { id: 'rn1', workspace_id: 'w', kind: 'note', title: '가짜 회의 노트', raw_text: '가짜', occurred_at: '2026-10-12T01:00:00Z', created_at: '2026-10-12T01:00:00Z', updated_at: '2026-10-12T01:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: { folder_id: U(302) } };
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: [structuredClone(note)] }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await treeEnter(page.locator(`[data-nx-tree] [data-nx-open="${U(301)}"]`));
  const main = page.locator(`#noteRows [data-nx-open="${U(302)}"]`);
  await expect(main).toBeVisible();
  return { errors, press: () => main.click(), dbl: () => main.dblclick(), menu: () => main.click({ button: 'right' }), panel: page.locator('#noteDocMenu'), open: async () => (await main.getAttribute('aria-expanded')) === 'true',
    inner: page.locator('#noteRows [data-note-row="rn1"]'), here: async () => (await page.locator(`[data-nx-tree] .ft-current [data-nx-open]`).getAttribute('data-nx-open')),
    treeSub: page.locator(`[data-nx-tree] [data-nx-open="${U(303)}"], [data-nx-tree] .ft-current [data-nx-open="${U(302)}"]`) };
}
const RIGHT_SCREENS = [['파일', filesRight], ['자료실', libraryRight], ['노트', notesRight]];
for (const [name, open] of RIGHT_SCREENS) test(`T5 ${name} PC 1280: 오른쪽 목록 폴더 줄 누르기 = 그 자리 펼치기·접기, 주소·위치·왼쪽 나무 그대로`, async ({ page }) => {
  test.setTimeout(90000);
  const s = await open(page);
  const url0 = page.url(), here0 = await s.here();
  await s.press();
  await expect.poll(s.open).toBe(true);
  await expect(s.inner).toBeVisible();
  expect(page.url()).toBe(url0);
  expect(await s.here()).toBe(here0);
  await expect(s.treeSub).toHaveCount(0); // 왼쪽 나무는 따라 펼치거나 강조하지 않는다
  await s.press();
  await expect.poll(s.open).toBe(false);
  await expect(s.inner).toBeHidden();
  expect(page.url()).toBe(url0);
  expect(s.errors).toEqual([]);
});

// T8(S69-76 UI-두번누르기없앰, 사용자 11/24 21:30 "폴더 두번 누르면 들어가지는데 너무 민감 더블클릭 없애고 그 폴더에 들어가는 건 ... 해서 들어가기로만"):
// 폴더 줄 두 번 누르기(PC 더블클릭·폰 두 번 탭) = 한 번 누르기 두 번(펼치기 → 접기)과 같다 — 주소·위치 그대로, 들어가지 않는다.
// 들어가기는 ⋯ 첫 줄 [이 폴더로 들어가기](PC는 우클릭도 같은 메뉴)로만. 폰 그 자리 펼치는 목록(PRESS_SCREENS)·PC 오른쪽 목록(RIGHT_SCREENS) 모두.
for (const [name, open] of PRESS_SCREENS) test(`T8 ${name} 폰 390: 폴더 두 번 누르기 = 들어가지 않음(펼치기·접기 두 번), ⋯ 첫 줄로만 들어감`, async ({ page }) => {
  test.setTimeout(90000);
  const s = await open(page, 390);
  const where = s.where || (async () => page.url()); // 들어갔는지: 주소(사진은 주소가 같아 '폴더 나무로' ‹ 단추가 생겼는지)
  const url0 = page.url(), at0 = await where();
  await s.dbl();
  await page.waitForTimeout(400);
  await expect.poll(s.open).toBe(false);
  expect(page.url()).toBe(url0);
  expect(await where()).toBe(at0);
  await pressMore(s);
  const enter = s.panel.locator('button').first();
  await expect(enter).toHaveText('이 폴더로 들어가기');
  await enter.click();
  await expect.poll(where).not.toBe(at0);
  expect(s.errors).toEqual([]);
});
// T9(UI-폴더줄크기 S69-99, 사용자 11/25 08:23 "오므리기 벌리기로 폴더 크기 다르게 보기 폴더 안으로 들어가기가 아니라 / 달력쪽 확대가 아니라 + - 느낌으로 사진 썸네일처럼"):
// 폴더 줄 위 두 손가락 벌리기 = 줄 크기 한 단계 크게, 오므리기 = 한 단계 작게(한 손짓에 한 단계). 들어가지 않고(주소·위치 그대로) 펼침도 그대로.
// 고른 단계는 서버(view_prefs.row_size)에 남아 새로고침해도 그대로. 들어가기는 ⋯ 첫 줄로만(T8). 화면 표는 PRESS_SCREENS(폰 390 터치).
const rowSizeNow = page => page.evaluate(() => document.documentElement.dataset.rowSize || 'm');
const rowH = l => l.evaluate(el => Math.round(el.getBoundingClientRect().height));
// 처음 줄 높이: 화면이 나무를 한 번 더 그리는 사이(사진 폴더 보기는 고른 직후 나무를 두 번 그림)에 잡은 줄은 떨어져 나가 높이 0으로 잰다.
// 붙어 있는 줄을 잴 때까지 기다린다(옛 PR 살리기 #3144: 20번 반복에서 h0=0 → '작게' 높이 36 < 0 실패 2번).
async function firstRowH(l) {
  let h = 0;
  await expect.poll(async () => (h = await rowH(l))).toBeGreaterThan(0);
  return h;
}
for (const [name, open] of PRESS_SCREENS) test(`T9 ${name} 폰 390: 두 손가락 벌리기·오므리기 = 줄 크기 한 단계(들어가지 않음), 새로고침해도 그대로`, async ({ page }) => {
  test.setTimeout(120000);
  const s = await open(page, 390);
  const server = s.prefs ? null : await installViewPrefsServer(page); // 이미 붙은 가짜 서버 상태(같은 쪽이면 처음 것을 돌려줌). 자료실은 자기 가짜 서버(s.prefs).
  const saved = () => (s.prefs ? s.prefs() : server.value)?.row_size ?? null;
  const where = s.where || (async () => page.url());
  const url0 = page.url(), at0 = await where(), open0 = await s.open();
  expect(await rowSizeNow(page)).toBe('m');
  const h0 = await firstRowH(s.row);
  await pinch(page, s.row, 'out');
  await expect.poll(() => rowSizeNow(page)).toBe('l');
  await expect.poll(() => rowH(s.row)).toBeGreaterThan(h0);
  expect(page.url(), '두 손가락으로 들어가지 않는다').toBe(url0);
  expect(await where()).toBe(at0);
  expect(await s.open(), '펼침도 그대로').toBe(open0);
  await expect.poll(saved).toBe('l');
  // 한 번의 손짓에 한 단계: 크게(l)에서 두 번 오므리면 보통 → 작게.
  await pinch(page, s.row, 'in');
  await expect.poll(() => rowSizeNow(page)).toBe('m');
  await expect.poll(saved).toBe(null); // 보통은 저장하지 않는다
  await pinch(page, s.row, 'in');
  await expect.poll(() => rowSizeNow(page)).toBe('s');
  await expect.poll(() => rowH(s.row)).toBeLessThan(h0);
  await expect.poll(saved).toBe('s');
  expect(page.url()).toBe(url0);
  expect(await where()).toBe(at0);
  // '두 손가락 벌리면 이 폴더만' 안내 글자가 없다.
  await expect(page.getByText('두 손가락 벌리면')).toHaveCount(0);
  await page.reload();
  await expect.poll(() => rowSizeNow(page), { timeout: 20000 }).toBe('s');
  expect(s.errors).toEqual([]);
});
// T9 PC: 손짓 칸 위 Ctrl+휠 한 번 = 한 단계(브라우저 확대가 아니라 줄 크기). 위로 = 크게, 아래로 = 작게.
for (const [name, open] of RIGHT_SCREENS) test(`T9 ${name} PC 1280: Ctrl+휠 = 줄 크기 한 단계, 화면 확대·들어가기 없음`, async ({ page }) => {
  test.setTimeout(90000);
  const s = await open(page, 1280);
  const server = s.prefs ? null : await installViewPrefsServer(page);
  const saved = () => (s.prefs ? s.prefs() : server.value)?.row_size ?? null;
  const url0 = page.url();
  const target = page.locator('.ft-pinch .ft-row.ft-folder .ft-main:visible').first();
  await target.hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -120);
  await page.keyboard.up('Control');
  await expect.poll(() => rowSizeNow(page)).toBe('l');
  await expect.poll(saved).toBe('l');
  await page.waitForTimeout(300);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, 120);
  await page.keyboard.up('Control');
  await expect.poll(() => rowSizeNow(page)).toBe('m');
  expect(page.url()).toBe(url0);
  expect(await page.evaluate(() => Math.round(visualViewport.scale * 100))).toBe(100);
  expect(s.errors).toEqual([]);
});
// S69-84: 폴드 펼침 880(왼쪽 나무 + 오른쪽 목록)도 PC와 같은 규칙.
for (const [name, open] of RIGHT_SCREENS) for (const width of [880, 1280]) test(`T8 ${name} ${width}: 오른쪽 목록 폴더 두 번 누르기 = 들어가지 않음, 우클릭(⋯ 같은 메뉴) 첫 줄로만 들어감`, async ({ page }) => {
  test.setTimeout(90000);
  const s = await open(page, width);
  const url0 = page.url(), here0 = await s.here();
  await s.dbl();
  await page.waitForTimeout(400);
  await expect.poll(s.open).toBe(false);
  expect(page.url()).toBe(url0);
  expect(await s.here()).toBe(here0);
  await s.menu();
  const enter = s.panel.locator('button').first();
  await expect(enter).toHaveText('이 폴더로 들어가기');
  await enter.click();
  await expect.poll(s.here).not.toBe(here0);
  expect(s.errors).toEqual([]);
});

// T6(S69-68 UI-두칸따로, 사용자 11/24 20:14 "우측에서의 폴더조작이 왼쪽에 영향 안미치게 반대로도. 원래 따로 조작하는게 의도임"):
// 두 칸 보기의 칸마다 펼침·지금 폴더가 따로 — 한 칸에서 펼치기·접기·들어가기를 해도 다른 칸은 그대로.
const TWO_FOLDERS = () => Array.from({ length: 24 }, (_, i) => libFolder('w' + i, null, { name: '가상 칸 폴더 ' + String(i).padStart(2, '0'), sort_order: 1024 * (i + 1) }));
const TWO_DOCS = () => Array.from({ length: 30 }, (_, i) => libDoc('w' + i, null));
const TWO_ITEMS = () => TWO_DOCS().map((d, i) => ({ document_id: d.id, folder_id: 'w' + (i % 3) }));
const lp = i => `#documentList [data-lu-pane-i="${i}"]`;
test('T6 자료실 1280 두 칸: 칸마다 펼침·들어가기가 따로', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await bootLibrary(page, 1280, { folders: TWO_FOLDERS(), items: TWO_ITEMS(), docs: TWO_DOCS(), group: '폴더', init: { viewPrefs: { library_two: true } } });
  await expect(page.locator('#documentList [data-lu-two]')).toBeVisible();
  const row = (i, id) => page.locator(`${lp(i)} [data-lu-nav="${id}"]`);
  // 왼쪽 칸에서 펼치면 오른쪽 칸 같은 폴더는 접힌 채, 오른쪽에서 펼쳐도 왼쪽은 그대로.
  await row(0, 'w0').click();
  await expect(row(0, 'w0')).toHaveAttribute('aria-expanded', 'true');
  await expect(row(1, 'w0')).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator(`${lp(1)} [data-lu-document="w0"]`)).toHaveCount(0);
  await row(1, 'w1').click();
  await expect(row(1, 'w1')).toHaveAttribute('aria-expanded', 'true');
  await expect(row(0, 'w1')).toHaveAttribute('aria-expanded', 'false');
  await row(1, 'w0').click();
  await expect(row(1, 'w0')).toHaveAttribute('aria-expanded', 'true');
  await row(1, 'w0').click();
  await expect(row(1, 'w0')).toHaveAttribute('aria-expanded', 'false');
  await expect(row(0, 'w0')).toHaveAttribute('aria-expanded', 'true'); // 오른쪽에서 접어도 왼쪽은 펼친 채
  // 오른쪽 칸에서 들어가도 왼쪽 칸 위치·펼침은 그대로.
  await row(1, 'w2').click({ button: 'right' });
  await page.locator('#luFolderMenu [data-lu-folder-action="enter"]').click();
  await expect(page.locator(`${lp(1)} .lu-pane-here`)).toHaveText('가상 칸 폴더 02');
  await expect(page.locator(`${lp(0)} .lu-pane-here`)).toHaveText('업무 자료');
  await expect(row(0, 'w0')).toHaveAttribute('aria-expanded', 'true');
  expect(errors).toEqual([]);
});
test('T6 파일 1280 두 칸: 칸마다 펼침·들어가기가 따로', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await startFiles(page, 1280);
  await openFiles(page, 1280, { two: true });
  await setFilesView(page, 'two');
  await expect(page.locator('#filesRoot [data-fx-pane-i="1"]')).toHaveCount(1);
  const pane = i => page.locator(`#filesRoot [data-fx-pane-i="${i}"] [data-fx-list]`);
  await expect(pane(0).locator('[data-fx-row="od:OD!1"]')).toBeVisible();
  // 오른쪽 칸은 구글 드라이브 맨 위에서 시작한다(서버 기억 없음 — 두 칸이 다른 곳).
  await expect(pane(1).locator('[data-fx-row="gd:gdFolder1"]')).toBeVisible();
  await pane(0).locator('[data-fx-row="od:OD!1"]').click();
  await expect(pane(0).locator('[data-fx-row="od:OD!1"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(pane(1).locator('[data-fx-row="gd:gdFolder1"]')).toHaveAttribute('aria-expanded', 'false');
  await pane(1).locator('[data-fx-row="gd:gdFolder1"]').click();
  await expect(pane(1).locator('[data-fx-row="gd:gdDoc1"]')).toBeVisible();
  await expect(pane(0).locator('[data-fx-row="od:OD!10"]')).toBeVisible(); // 오른쪽 칸에서 펼쳐도 왼쪽 칸 펼침 그대로
  await pane(0).locator('[data-fx-row="od:OD!1"]').click();
  await expect(pane(0).locator('[data-fx-row="od:OD!10"]')).toHaveCount(0);
  await expect(pane(1).locator('[data-fx-row="gd:gdDoc1"]')).toBeVisible(); // 왼쪽 칸에서 접어도 오른쪽 칸 펼침 그대로
  await pane(0).locator('[data-fx-row="od:OD!1"]').click();
  // 오른쪽 칸에서 들어가도 왼쪽 칸 위치·펼침은 그대로.
  await pane(1).locator('[data-fx-row="gd:gdFolder1"]').click({ button: 'right' });
  await page.locator('#rowMenu').getByRole('button', { name: '이 폴더로 들어가기' }).click();
  await expect(pane(1).locator('[data-fx-row="gd:gdFolder1"]')).toHaveCount(0);
  await expect(pane(1).locator('[data-fx-row="gd:gdDoc1"]')).toBeVisible();
  await expect(pane(0).locator('[data-fx-row="od:OD!1"]')).toHaveAttribute('aria-expanded', 'true');
  await expect(pane(0).locator('[data-fx-row="od:OD!10"]')).toBeVisible();
  expect(errors).toEqual([]);
});

// T7(S69-68, 사용자 11/24 20:15 "왼쪽에서 오른쪽으로 드래그를 하거나 조작을 하면 그 조작하기 직전 화면에 멈춰져있어야하는데 자꾸 위치가 바뀌어"):
// 두 칸을 각각 내려 둔 채 왼쪽 칸 자료를 오른쪽 칸 폴더에 끌어 놓으면 두 칸 모두 스크롤 자리·펼침이 그대로(옮긴 곳을 저절로 펼치지 않음).
test('T7 자료실 1280 두 칸: 끌어 놓기·펼치기 뒤 두 칸 스크롤·펼침 그대로', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, s } = await bootLibrary(page, 1280, { folders: TWO_FOLDERS(), items: TWO_ITEMS(), docs: TWO_DOCS(), group: '폴더', init: { viewPrefs: { library_two: true } } });
  await expect(page.locator('#documentList [data-lu-two]')).toBeVisible();
  await page.locator(`${lp(0)} [data-lu-nav="w0"]`).click();
  await page.locator(`${lp(1)} [data-lu-nav="w1"]`).click();
  const list = i => page.locator(`${lp(i)} .lu-pane-list`);
  for (const i of [0, 1]) expect(await list(i).evaluate(el => el.scrollHeight > el.clientHeight + 100)).toBe(true);
  await list(0).evaluate(el => { el.scrollTop = 150; });
  await list(1).evaluate(el => { el.scrollTop = el.scrollHeight; });
  const tops = () => Promise.all([0, 1].map(i => list(i).evaluate(el => Math.round(el.scrollTop))));
  const opened = () => Promise.all([0, 1].map(i => page.locator(`${lp(i)} [data-lu-nav][aria-expanded="true"]`).evaluateAll(xs => xs.map(x => x.dataset.luNav))));
  const top0 = await tops(), open0 = await opened();
  expect(top0[0]).toBe(150); expect(top0[1]).toBeGreaterThan(150);
  // 보이는 자료 줄(왼쪽)과 보이는 폴더 줄(오른쪽)을 고른다(시험 도구가 스크롤하지 않게).
  // 칸 위·아래 가장자리(EDGE px, drag-edge-scroll.js)는 끄는 동안 저절로 굴리는 자리라 그 밖(칸 안쪽)의 줄만 고른다 —
  // 전에는 위 가장자리 20px 밖이면 골라, 그 줄 위로 끌고 가는 동안 칸이 몇 px 올라가 스크롤 자리가 어긋났다(CI에서 587 → 584).
  const inView = (i, sel) => page.evaluate(([p, q, edge]) => { const l = document.querySelector(p + ' .lu-pane-list').getBoundingClientRect(); return [...document.querySelectorAll(p + ' ' + q)].find(x => { const r = x.getBoundingClientRect(); return r.top > l.top + edge + 4 && r.bottom < l.bottom - edge - 4; })?.getAttribute(q.slice(1, -1)); }, [lp(i), sel, EDGE]);
  const doc = await inView(0, '[data-lu-document]'), to = await inView(1, '[data-lu-nav]');
  expect(doc && to).toBeTruthy();
  await dragByName(page.locator(`${lp(0)} [data-lu-document="${doc}"]`), page.locator(`${lp(1)} [data-lu-nav="${to}"]`));
  await expect.poll(() => s.items.find(x => x.document_id === doc)?.folder_id).toBe(to);
  await expect.poll(tops).toEqual(top0);
  expect(await opened()).toEqual(open0);
  // 펼치기·접기(보이는 줄)도 두 칸 자리 그대로.
  const fold = await inView(1, '[data-lu-nav]');
  await page.locator(`${lp(1)} [data-lu-nav="${fold}"]`).click();
  await page.locator(`${lp(1)} [data-lu-nav="${fold}"]`).click();
  await expect.poll(tops).toEqual(top0);
  expect(errors).toEqual([]);
});

// ---------- S9. 폴더 고르기 창(LIB-폴더창들어가기, 사용자 11/24 18:04 → S69-62 [파일] '옮길 곳' 창 하나로) ----------
// 폴더를 눌러도 바로 실행하지 않는다: 누르면 선택 + 펼치기(하위 폴더가 보임), 실행 단추([여기에 옮기기])에만 실행, ✕(닫기)면 그대로.
async function libraryPick(page, width) {
  const folders = [libFolder('top', null, { name: '가상 위 폴더', sort_order: 1024 }), libFolder('mid', null, { name: '가상 가운데', parent_id: 'top', sort_order: 1024 }),
    libFolder('leaf', null, { name: '가상 끝', parent_id: 'mid', sort_order: 1024 }), libFolder('side', null, { name: '가상 옆', sort_order: 2048 })];
  const { s, errors } = await bootLibrary(page, width, { folders, items: [], docs: [libDoc('d1', null)], group: '폴더' });
  await expandLibraryTree(page);
  await openMove(page, 'd1', width);
  return { errors, panel: movePicker(page), writes: () => s.writes.length, tap: width < 761 };
}
const S9_SCREENS = [['자료실 폴더로 옮기기', libraryPick]];
for (const [name, open] of S9_SCREENS) for (const width of [390, 1280]) test.describe(`S9 ${name} ${width}`, () => {
  test.use({ hasTouch: width < 761 });
  test(`S9 ${name} ${width}: 상위 폴더 누르기 = 선택·펼치기(실행 없음), 실행 단추에만 실행, 닫으면 그대로`, async ({ page }) => {
    const { errors, panel, writes, tap } = await open(page, width);
    const press = l => tap ? l.tap() : l.click();
    const row = id => panel.locator(`.fx-dest-tree [data-fx-dest-pick="${id}"]`);
    const ok = panel.locator('[data-fx-dest-go]');
    await expect(row('mid')).toHaveCount(0);
    await press(row('top'));
    await expect(panel).toBeVisible();
    await expect(row('mid')).toBeVisible();
    await press(row('mid'));
    await press(row('leaf'));
    await expect(row('leaf')).toHaveAttribute('aria-current', 'true');
    await expect(ok).toBeEnabled();
    expect(writes()).toBe(0);
    await press(panel.locator('[data-fx-dest-close]'));
    await expect(panel).toHaveCount(0);
    expect(writes()).toBe(0);
    expect(errors).toEqual([]);
  });
});

// ---------- P4. 폰 길게 누르기 = 선택 모드 + 그 줄 선택, 메뉴는 ⋯ (S69 LONGPRESS-선택, 사용자 11/24 18:06) ----------
// "이 상태에서 꾹 누르면 선택이 활성화되는 거야. … 이거는 선택한 상태가 되는 거야. 우클릭 메뉴는 옆에 점점점으로 활성화"
// 공용 규칙: app/select-mode.js holdPick(꺼져 있으면 켜고 그 줄을 고름, 켜져 있으면 더함 — 토글 아님). 끌기는 움직였을 때만(library-folder-drag.spec.mjs).
// 새 목록 화면이 생기면 HOLD_SCREENS에 한 줄 더한다. 노트는 basket-note-folder.spec.mjs, 파일 목록 줄은 files-touch-drag.spec.mjs, 사진 작은 그림은 library-photo-pick.spec.mjs.
// 화면마다 돌려줄 것: first·second(꾹 누를 줄·누를 줄), bar(선택 막대), countIs(n)(막대 개수 글), isPicked(줄)(고름 표시), tap(줄)(한 번 누르기), more(줄)(⋯), menu(메뉴 상자).
const P4_FOLDERS = [libFolder('fa', 'top-a', { name: '가상 A', sort_order: 1024 }), libFolder('fc', 'child-a1', { name: '가상 C', parent_id: 'fa', sort_order: 0 })];
async function libraryRows(page, width = 390) {
  const r = await bootLibrary(page, width, { folders: P4_FOLDERS, items: [{ document_id: 'a-1', folder_id: 'fc' }], group: '폴더' });
  if (width < 600) await expandLibraryTree(page);
  const rows = page.locator('#documentList [data-lu-document]:visible');
  await expect.poll(() => rows.count()).toBeGreaterThan(1);
  const [a, b] = [await rows.nth(0).getAttribute('data-lu-document'), await rows.nth(1).getAttribute('data-lu-document')];
  const row = id => page.locator(`#documentList [data-lu-document="${id}"]`);
  const count = page.locator('#librarySelectCount');
  return {
    errors: r.errors, first: row(a), second: row(b),
    bar: page.locator('#librarySelectBar'), countIs: n => expect(count).toHaveText(`${n}개 선택됨`),
    isPicked: l => expect(l.locator('[data-lu-pick]')).toBeChecked(), tap: l => l.locator('h3,.lu-row-title').first().tap(),
    more: l => l.locator('[data-lu-menu]'), menu: page.locator('#luMorePanel'),
  };
}
// S69-84 목록 엔진 통일 ①(사용자 11/24 23:57 "폴드 펼침 화면에서도 꾹 눌러 선택 등 움직임 통일"): 폴드 펼침·PC 왼쪽 나무 폴더 줄도 같은 규칙(폴더째 고름).
// 원인(사실): 길게 누르기를 오른쪽 목록에만 걸어 두어 왼쪽 나무 줄은 꾹 눌러도 아무 일이 없었고, 나무 줄에는 ⋯도 없었다.
async function libraryTree(page, width) {
  const folders = [libFolder('fa', 'top-a', { name: '가상 A', sort_order: 1024 }), libFolder('fb', 'top-b', { name: '가상 B', sort_order: 2048 })];
  const r = await bootLibrary(page, width, { folders, items: [{ document_id: 'a-1', folder_id: 'fa' }], group: '폴더' });
  const nav = id => page.locator(`#libraryFolderNav [data-lu-nav="${id}"]`);
  await expect(nav('fb')).toBeVisible();
  const count = page.locator('#librarySelectCount');
  const rowOf = l => l.locator('xpath=ancestor::*[contains(@class,"ft-row")][1]');
  return {
    errors: r.errors, first: nav('fa'), second: nav('fb'),
    bar: page.locator('#librarySelectBar'), countIs: n => expect(count).toHaveText(`폴더 ${n} 선택됨`),
    isPicked: l => expect(rowOf(l)).toHaveClass(/lu-folder-picked/), tap: l => l.tap(),
    more: l => rowOf(l).locator('[data-lu-nav-more]'), menu: page.locator('#luFolderMenu'),
  };
}
// S69-75 LONGPRESS-폰나무(2026-11-24 사용자 "파일 목록에 보이는 파일 폴더 꾹 눌러도 선택 안되는데?"): [파일] 폰 첫 화면 나무(저장소 상자)의 폴더 줄·파일 줄.
async function filesTreeRows(page, width = 390) {
  const { errors } = await startFiles(page, width);
  await openFiles(page, width);
  const tree = page.locator('#filesRoot [data-fx-tree]');
  const bar = page.locator('#filesRoot [data-fx-bar]');
  const base = { errors, bar, countIs: n => expect(bar.locator('.fx-bar-t')).toHaveText(`${n}개`), isPicked: l => expect(l).toHaveClass(/fx-picked/), tap: l => l.tap(), menu: page.locator('#rowMenu') };
  // S70-33: 나무는 먼저 보이고 상자들이 따로 읽힌다 — 폰 나무 맨 위 '최근' 상자가 늦게 오면 아래 줄이 통째로 밀리고(약 280px),
  // 다른 상자가 늦게 오면 나무를 다시 그린다. 자리를 재서 누르는 시험(꾹 누르기·누르기)이 엉뚱한 줄을 누르지 않게, 다 읽힌 나무를 기다린다.
  // ('최근' 상자는 폰 나무에만 있다.)
  const settled = async () => { if (width < 600) await expect(tree.locator('[data-fx-box="recent"]')).toBeVisible(); await expect(tree.locator('kptu-wait')).toHaveCount(0); };
  if (width < 600) {
    const fold = key => tree.locator(`[data-fx-tog="${key}"]`);
    await settled();
    await expect(fold('od:OD!1')).toBeVisible();
    return { ...base, first: fold('od:OD!1'), second: fold('gd:gdFolder1'), more: l => l.locator('xpath=..').locator('[data-fx-tmenu]') };
  }
  // 폴드 펼침·PC 한 칸 왼쪽 나무: 폴더 줄 이름 단추(data-fx-go). 저장소 맨 위 줄(폴더 아님)은 빼고 처음 두 폴더.
  const mains = tree.locator('.ft-row[data-fx-fold] > .ft-main[data-fx-go]:not([data-fx-id=""])');
  await expect.poll(() => mains.count()).toBeGreaterThan(1);
  await settled();
  const key = async i => mains.nth(i).locator('xpath=..').getAttribute('data-fx-fold');
  const main = k => tree.locator(`.ft-row[data-fx-fold="${k}"] > .ft-main`);
  return { ...base, first: main(await key(0)), second: main(await key(1)), more: l => l.locator('xpath=..').locator('[data-fx-tmenu]') };
}
// 노트 목록 줄(폴드·PC 오른쪽 목록)과 왼쪽 나무 폴더 줄. 폰 390 노트 줄은 basket-note-folder.spec.mjs.
async function notesRows(page, width, { tree = false } = {}) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const row = (id, title) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title, occurred_at: '2026-10-10T00:00:00Z', created_at: '2026-10-10T00:00:00Z', updated_at: '2026-10-10T00:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: { folder_id: U(1) } });
  const rows = [row('n1', '가상 노트 1'), row('n2', '가상 노트 2')];
  const folders = [{ id: U(1), workspace_id: 'w', parent_id: null, name: '가상 회의', sort_order: 1024, created_at: '2026-10-01T00:00:00Z' }, { id: U(2), workspace_id: 'w', parent_id: null, name: '가상 기획', sort_order: 2048, created_at: '2026-10-01T00:00:00Z' }];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(rows) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  const count = page.locator('[data-nx-select-count]');
  // 노트는 꾹 누른 뒤 0.6초 동안 따라오는 누르기를 먹는다(Date.now 기준). openHome이 시계를 멈춰 두므로 꾹 누른 뒤 시계를 1초 돌린다.
  const afterHold = async () => page.clock.setFixedTime(await page.evaluate(() => Date.now() + 1000));
  const base = { errors, afterHold, bar: page.locator('[data-nx-select-bar]'), countIs: n => expect(count).toHaveText(`${n}개 선택됨`), menu: page.locator('#noteDocMenu') };
  if (tree) {
    const folder = id => page.locator(`[data-nx-tree] [data-nx-folder="${id}"]`);
    await expect(folder(U(2))).toBeVisible();
    return { ...base, first: folder(U(1)).locator('.ft-main'), second: folder(U(2)).locator('.ft-main'),
      isPicked: l => expect(l.locator('xpath=..')).toHaveClass(/ft-picked/), tap: l => l.tap(), more: l => l.locator('xpath=..').locator('[data-nx-folder-more]') };
  }
  await treeEnter(page.locator(`[data-nx-tree] [data-nx-folder="${U(1)}"] .ft-main`));
  const note = id => page.locator(`#noteRows [data-nx-note="${id}"]`);
  await expect(note('n2')).toBeVisible();
  return { ...base, first: note('n1'), second: note('n2'),
    isPicked: l => expect(l).toHaveClass(/nx-picked/), tap: l => l.locator('.basket-title-text').tap(), more: l => l.locator('[data-note-row-more]') };
}
// 사진 격자 작은 그림(전부터 같은 동작 — 폭과 상관없이 꾹 누르기 = 고르기). 메뉴는 PC 우클릭이라 ⋯ 확인은 없다.
async function photoTiles(page, width) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  await openHome(page);
  await installViewPrefsServer(page);
  const media = [0, 1, 2, 3].map(i => ({ id: 'P' + i, name: 'p.jpg', day: '2026-10-05', taken_at: `2026-10-05T0${8 - i}:00:00.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null }));
  await page.route(u => u.origin === SB && ['/rest/v1/app_diary_stars', '/rest/v1/app_photo_tags', '/rest/v1/app_photo_tag_items'].includes(u.pathname), r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true } });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'photo-urls') return r.fulfill({ json: { urls: {}, failed: {} } });
    if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': media.length }, total: media.length } });
    if (body.action === 'library') return r.fulfill({ json: { items: media, next_cursor: null, indexing: false } });
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
  await clickView(page, 'photos');
  const tile = i => page.locator(`#photosRoot [data-photos-open="${i}"]`);
  await expect(tile(1)).toBeVisible();
  return { errors, first: tile(0), second: tile(1), bar: page.locator('#photosRoot [data-photos-sel]'),
    countIs: n => expect(page.locator('#photosRoot [data-photos-sel-count]')).toHaveText(`${n}개 선택됨`),
    isPicked: l => expect(l).toHaveClass(/photo-picked/), tap: l => l.tap(), more: null, menu: null };
}
// PHOTO-폰폴더나무·꾹끌기 C(2026-11-29 사용자 "사진 폴더 꾹 눌러서 드래그해서 다른 폴더로 이동 안됨"): 사진 [폴더] 폴더 줄도 꾹 누르기 = 그 폴더 고르기.
async function photoFolderRows(page, width) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  // [폴더]를 주소로 바로 연다(칩을 바꾸면 '이전 칩' 기록 칸이 생겨 S11의 '고르기가 아닐 때 뒤로가기 = 이 화면을 떠남'이 칩 되돌리기가 된다).
  await openHome(page, { query: '?view=photos&tab=folders', beforeLoad: async () => {
  await installViewPrefsServer(page);
  await page.route(u => u.origin === SB && ['/rest/v1/app_diary_stars', '/rest/v1/app_photo_tags', '/rest/v1/app_photo_tag_items', '/rest/v1/app_folder_prefs'].includes(u.pathname), r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true } });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'photo-urls') return r.fulfill({ json: { urls: {}, failed: {} } });
    if (body.action === 'months') return r.fulfill({ json: { months: {}, total: 0 } });
    if (body.action === 'library') return r.fulfill({ json: { items: [], next_cursor: null, indexing: false } });
    if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '가상 카메라', count: 0, total: 2 }, folders: [{ id: 'S1', name: '가상 가', parent_id: 'T', enabled: true, count: 1, total: 1 }, { id: 'S2', name: '가상 나', parent_id: 'T', enabled: true, count: 1, total: 1 }], indexing: false } });
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
  } });
  const row = id => page.locator(`#photosRoot [data-photos-folder="${id}"]`).first();
  await expect(row('S2')).toBeVisible();
  return { errors, first: row('S1'), second: row('S2'), bar: page.locator('#photosRoot [data-photos-fsel]'),
    countIs: n => expect(page.locator('#photosRoot [data-photos-fsel-count]')).toHaveText(`${n}개 선택됨`),
    isPicked: l => expect(l).toHaveClass(/ft-picked/), tap: l => l.locator('.ft-main').tap(), more: l => l.locator('.nx-more'), menu: page.locator('#photosFolderMenu') };
}
// 저장한 글 줄(PCM5, 2026-12-09 사용자 결정 대안 ①): 넓은 화면 손가락 꾹 누르기 = 고르기(폰 폭은 오른쪽 밀기가 고르기라 표에 넓은 폭만).
async function readingRows(page, width) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  await openHome(page);
  await installViewPrefsServer(page);
  const item = n => ({ id: U(320 + n), url: `https://example.com/${n}`, title: `가상 저장 글 ${n}`, site: 'example.com', saved_at: `2026-11-2${n}T01:00:00Z`, read_at: null, body_state: 'ok',
    body_at: '2026-11-25T01:00:10Z', business_area_id: null, updated_at: '2026-11-25T01:00:10Z', folder_id: null, body: '가상 본문' });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_reading_items', r => { if (r.request().method() !== 'GET') return r.fulfill({ status: 500, json: {} }); const one = (new URL(r.request().url()).searchParams.get('id') || '').replace(/^eq\./, ''); return r.fulfill({ json: [1, 2, 3].map(item).filter(x => !one || x.id === one) }); });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_reading_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_highlights', r => r.fulfill({ json: [] }));
  await page.evaluate(() => window.KPTURouter.go('reading'));
  const list = page.locator('#readingView [data-rd-list]');
  await list.locator('.rd-switch [data-filter-value="all"]').click();
  const row = n => list.locator(`.rd-row[data-rd-pick="${U(320 + n)}"]`);
  await expect(row(1)).toBeVisible(); await expect(row(2)).toBeVisible();
  return { errors, first: row(1), second: row(2), bar: page.locator('#readingView .row-swipe-pickbar'),
    countIs: n => expect(page.locator('#readingView .row-swipe-pick-count')).toContainText(`${n}`),
    isPicked: l => expect.poll(() => l.evaluate(el => getComputedStyle(el).boxShadow)).toContain('inset'),
    tap: l => l.locator('.rd-nm').tap(), more: l => l.locator('[data-rd-more]'), menu: page.locator('#rdRowMenu') };
}
// [이름, 여는 함수(page, 폭), 폭들]. 폰 390·폴드 펼침 880·PC 1280(손가락 화면 노트북) — 폭이 아니라 손가락이냐 마우스냐로 같은 규칙.
const HOLD_SCREENS = [
  ['자료실 목록 줄', libraryRows, [390, 880, 1280]],
  ['자료실 왼쪽 나무 폴더 줄', libraryTree, [880, 1280]],
  ['파일 나무 줄', filesTreeRows, [390, 880, 1280]],
  ['노트 목록 줄', notesRows, [880, 1280]],
  ['노트 왼쪽 나무 폴더 줄', (page, w) => notesRows(page, w, { tree: true }), [880, 1280]],
  ['사진 작은 그림', photoTiles, [390, 880, 1280]],
  ['사진 폴더 줄', photoFolderRows, [390, 880, 1280]],
  ['저장한 글 줄', readingRows, [880, 1280]],
];
// V89-ST2: 화면이 줄을 다시 그리는 순간(사진 폴더 보기는 첫 화면에서 나무를 두 번 그림)에 집은 줄은 떨어져 나가 크기가 0이라 (0,0)을 쟀고,
// 손가락이 줄 사이 빈 자리에 닿아 꾹 누르기가 시작되지 않았다(S11·P4 사진 폴더 줄 간헐 실패). 줄이 붙어 있고 크기가 잡힌 것을 확인한 자리만 쓴다(없으면 다시 집어 기다림).
async function centerOf(l) {
  let p = null;
  await expect.poll(async () => {
    p = await l.evaluate(el => {
      if (!el.isConnected) return null;
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const t = el.querySelector('h3,.lu-row-title') || el; const r = t.getBoundingClientRect();
      return r.width > 0 && r.height > 0 ? { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2 } : null;
    });
    return !!p;
  }, { message: '꾹 누를 줄이 붙어 있고 크기가 잡히기를 기다림' }).toBe(true);
  return p;
}
// 시험 도구 자체 시험: 줄이 늦게 그려져도(처음엔 크기 0) 줄 위의 자리를 돌려준다.
test('centerOf: 늦게 그려지는 줄도 (0,0)이 아니라 줄 위 자리를 돌려준다', async ({ page }) => {
  await page.setContent('<main><div id="r" style="display:none;margin:40px"><h3>가상 폴더</h3></div></main>');
  setTimeout(() => page.evaluate(() => { document.getElementById('r').style.display = 'block'; }).catch(() => {}), 300);
  const p = await centerOf(page.locator('#r'));
  expect(p.x).toBeGreaterThan(0); expect(p.y).toBeGreaterThan(0);
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('#r') !== null, p)).toBe(true);
});
async function holdAt(page, l) {
  const p = await centerOf(l), cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y, id: 0 }] });
  await page.waitForTimeout(700);
  // S71-16: 손을 떼기 전에 화면이 밀린 시계 일을 다 했는지 확인한다. 바쁜 CI에서 화면 일이 0.5초 넘게 막히면 브라우저는 밀린 꾹 누르기 타이머보다
  // 손 떼기 입력을 먼저 처리해, 0.7초 누른 손이 짧은 누르기(사진 열기)가 됐다(사람은 고르기 표시를 보고서야 손을 뗀다).
  // 지금 건 setTimeout(0)이 돌았다 = 그보다 먼저 울릴 차례였던 꾹 누르기 타이머(0.5초)도 이미 돌았다.
  await page.evaluate(() => new Promise(r => setTimeout(r, 0)));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
  // 꾹 누른 뒤 따라오는 클릭 하나는 화면이 잠깐 먹는다(꾹 누르기 끝 표시). 사람처럼 잠깐 뒤에 다음 손짓.
  await page.waitForTimeout(650);
}
test.describe('P4 손가락 화면(폰 390·폴드 880·PC 1280) 터치', () => {
  test.use({ hasTouch: true });
  for (const [name, open, widths] of HOLD_SCREENS) for (const width of widths) test(`P4 ${name} ${width}: 줄 길게 누르기 = 선택 모드 + 그 줄 선택(메뉴 없음), 다른 줄 누르면 2개, ⋯ = 메뉴`, async ({ page }) => {
    const s = await open(page, width);
    const hold = async l => { await holdAt(page, l); await s.afterHold?.(); };
    await expect(s.bar).toBeHidden();
    const url = page.url();
    await hold(s.first);
    await expect(s.bar).toBeVisible();
    await s.countIs(1);
    await s.isPicked(s.first);
    if (s.menu) await expect(s.menu).toBeHidden();
    // 다시 길게 눌러도 풀리지 않는다(토글 아님).
    await hold(s.first);
    await s.countIs(1);
    if (s.menu) await expect(s.menu).toBeHidden();
    // 선택 모드에서 다른 줄을 한 번 누르면 더한다(나무 폴더 줄도 들어가기·펼치기 아님 — 주소 그대로).
    await s.tap(s.second);
    await s.countIs(2);
    await s.isPicked(s.second);
    expect(page.url()).toBe(url);
    // 메뉴는 줄 오른쪽 ⋯로(꾹 누른 바로 뒤에도 ⋯는 삼키지 않는다).
    // PCM3·4(C6·C11): 넓은 화면은 줄 ⋯가 없다 — 하나만 남기고(다시 눌러 풀기) 고르기 막대 [메뉴] = 그 줄의 메뉴(같은 메뉴 상자).
    if (s.more) {
      const dots = s.more(s.second);
      if (await dots.count() && await dots.first().isVisible()) await dots.first().tap();
      else {
        await s.tap(s.second);
        await s.countIs(1);
        const barMenu = page.locator(`${SEL_BAR_MENU}, [data-photos-fact-more]`).filter({ visible: true });
        await expect(barMenu, '넓은 화면: 고르기 막대에 [메뉴]').toHaveCount(1);
        await barMenu.tap();
      }
      await expect(s.menu).toBeVisible();
    }
    expect(s.errors).toEqual([]);
  });
});

// D5 폴드 880 손가락(S69-84): 오른쪽 목록 자료 줄을 꾹 눌러 왼쪽 나무 폴더 줄로 끌어 놓으면 그 폴더로 옮긴다. 왼쪽 나무 폴더 줄도 꾹 눌러 끌면 폴더째 옮긴다.
// 원인(사실): 손가락 길게 누르기를 오른쪽 목록에만 걸어 두어 나무 줄은 잡히지 않았다(놓기는 나무도 받았다).
test.describe('D5 폴드 880 손가락', () => {
  test.use({ hasTouch: true });
  test('D5 자료실 폴드 880: 목록 줄 → 왼쪽 나무 폴더로 끌어 놓기, 나무 폴더 줄 → 다른 나무 폴더로 끌어 놓기', async ({ page }) => {
    test.setTimeout(90000);
    const folders = [libFolder('fa', 'top-a', { name: '가상 A', sort_order: 1024 }), libFolder('fb', 'top-b', { name: '가상 B', sort_order: 2048 }), libFolder('fc', 'top-c', { name: '가상 C', sort_order: 3072 })];
    const { s, errors } = await bootLibrary(page, 880, { folders, items: [{ document_id: 'a-1', folder_id: 'fa' }], group: '폴더' });
    const nav = id => page.locator(`#libraryFolderNav [data-lu-nav="${id}"]`);
    await treeEnter(nav('fa'));
    const docRow = page.locator('#documentList [data-lu-document="a-1"]');
    await expect(docRow).toBeVisible();
    await touchDrag(page, docRow, nav('fb'), { hold: 700 });
    await expect.poll(() => s.items.find(x => x.document_id === 'a-1')?.folder_id).toBe('fb');
    await page.waitForTimeout(700);
    await touchDrag(page, nav('fc'), nav('fb'), { hold: 700 });
    await expect.poll(() => s.folders.find(f => f.id === 'fc')?.parent_id ?? null).toBe('fb');
    // 끌기는 고르기가 아니다(선택 모드가 켜지지 않음).
    await expect(page.locator('#librarySelectBar')).toBeHidden();
    expect(errors).toEqual([]);
  });
});

// ---------- S4 폴더 줄: 사각형으로 폴더 줄 고르기(S69-69 LIB-사각형폴더, 사용자 11/24 20:18 "이렇게 드래그하면 다 선택이 돼야하는데") ----------
// 두 칸 보기 오른쪽 칸에서 빈 폴더 줄 여럿을 사각형으로 덮으면 폴더째 골라지고(위 막대 '폴더 N 선택됨'), [폴더로 옮기기]는 폴더째 옮기고, [삭제]는 폴더째 휴지통으로.
// 한 칸 탐색기 폴더 줄도 같은 규칙(tests/app-e2e/library-marquee-anywhere.spec.mjs). 이름은 지어낸 것, 가짜 서버.
async function libraryFolderRows(page) {
  const folders = [libFolder('top', null, { name: '가상 위원회', sort_order: 1024 }), libFolder('dst', null, { name: '가상 보관', sort_order: 2048 }),
    ...[0, 1, 2, 3].map(i => libFolder('k' + i, null, { name: `가상 ${i + 1}차`, parent_id: 'top', sort_order: 1024 * (i + 1) }))];
  const r = await bootLibrary(page, 1440, { folders, items: [], docs: [libDoc('d-1', null)], group: '폴더', init: { viewPrefs: null } });
  const pane = '#documentList [data-lu-pane-i="1"]';
  await page.locator(`${pane} [data-lu-nav="top"]`).click({ button: 'right' });
  await page.locator('#luFolderMenu [data-lu-folder-action="enter"]').click();
  for (let i = 0; i < 4; i++) await expect(page.locator(`${pane} [data-lu-nav="k${i}"]`)).toBeVisible();
  return { ...r, pane };
}
// 오른쪽 칸 마지막 폴더 줄 아래 빈 곳에서 k1 줄 가운데까지 위로 끈다(처음 고르면 위 막대가 나타나 줄이 내려가므로 그 뒤 화면에서 끝점을 다시 잰다).
async function marqueeFolders(page, pane) {
  const from = await page.locator(`${pane} .lu-pane-list`).evaluate(list => { const rows = [...list.querySelectorAll('.ft-row')], last = rows[rows.length - 1].getBoundingClientRect(), b = list.getBoundingClientRect(); return { x: last.left + last.width / 2, y: Math.min(b.bottom - 10, last.bottom + 40) }; });
  const mid = () => page.locator(`${pane} [data-lu-nav="k1"]`).evaluate(el => { const b = el.closest('.ft-row').getBoundingClientRect(); return b.top + b.height / 2; });
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(from.x + 6, from.y - 8, { steps: 3 });
  await expect(page.locator('.marquee-box')).toBeVisible();
  await page.mouse.move(from.x + 20, await mid(), { steps: 6 });
  await page.waitForTimeout(80);
  await page.mouse.move(from.x + 24, await mid(), { steps: 3 });
  await page.mouse.up();
  await expect(page.locator('.marquee-box')).toHaveCount(0);
}
test('S4 자료실 두 칸 PC 1440: 사각형으로 폴더 줄 고르기 — 폴더째 골라지고 [폴더로 옮기기]는 폴더째 옮긴다', async ({ page }) => {
  test.setTimeout(60000);
  const { s, errors, pane } = await libraryFolderRows(page);
  await marqueeFolders(page, pane);
  await expect(page.locator('#librarySelectBar')).toBeVisible();
  await expect(page.locator('#librarySelectCount')).toHaveText('폴더 3 선택됨');
  await expect(page.locator(`${pane} .ft-row.lu-folder-picked`)).toHaveCount(3);
  await expect(page.locator(`${pane} .ft-row:has([data-lu-nav="k0"])`)).not.toHaveClass(/lu-folder-picked/);
  await page.locator('#librarySelectFolder').click();
  await expect(movePicker(page)).toBeVisible();
  await pickMove(page, 'dst', 1440);
  await expect.poll(() => ['k1', 'k2', 'k3'].map(id => s.folders.find(f => f.id === id)?.parent_id)).toEqual(['dst', 'dst', 'dst']);
  expect(s.folders.find(f => f.id === 'k0').parent_id).toBe('top');
  await expect(page.locator('#librarySelectBar')).toBeHidden();
  expect(errors).toEqual([]);
});
test('S4 자료실 두 칸 PC 1440: 사각형으로 고른 폴더 줄 [삭제]는 묻지 않고(K1 한 규칙 I-6: 되돌리기가 있으니) 폴더째 휴지통으로, 되돌리기 한 번에 모두', async ({ page }) => {
  test.setTimeout(60000);
  const { s, errors, pane } = await libraryFolderRows(page);
  await marqueeFolders(page, pane);
  await expect(page.locator('#librarySelectCount')).toHaveText('폴더 3 선택됨');
  await page.locator('#librarySelectDelete').click();
  await expect.poll(() => s.trash.map(t => t.root).sort()).toEqual(['k1', 'k2', 'k3']);
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await expect(page.locator(`${pane} [data-lu-nav="k1"]`)).toHaveCount(0);
  await expect(page.locator('#librarySelectBar')).toBeHidden();
  await page.locator('.kptu-undo-notice [data-undo-action]').click();
  await expect.poll(() => s.rpc.filter(r => r.fn === 'app_trash_restore').map(r => r.id).sort()).toEqual(['k1', 'k2', 'k3']);
  expect(errors).toEqual([]);
});

// ---------- S4·D 펼친 안쪽 폴더 줄 사각형 고르기 + 여럿 끌어 점선 폴더에 놓기(S70-08b, 사용자 11/25 09:45·09:47) ----------
// 09:47 "하이폴더 펼친 다음에 드래그 했는데 여러 개 선택이 안 돼": 위 폴더를 펼친 뒤 그 안쪽 폴더 줄들을 사각형으로 덮으면 폴더째 골라지고, 끌어 다른 폴더에 놓으면 모두 옮겨진다(한 칸·두 칸).
// 09:45 점선('여기에 놓기')이 뜬 폴더에 놓았는데 '순서를 바꿨어요'(그때는 S70-08 전이라 한 폴더만 끌렸다): 여럿을 고른 채 끌면 폴더 줄은 어디든 '안으로'(점선)만이고
// 놓으면 그 안 — 머무는 동안 그 폴더가 저절로 펼쳐져도 같다. 이름은 지어낸 것, 가짜 서버.
const NEST = ['n0', 'n1', 'n2', 'n3'];
const parentIs = (s, id) => s.folders.find(f => f.id === id)?.parent_id || null;
const rectOf = (page, sel) => page.locator(sel).first().evaluate(el => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; });
// 'up'(위 폴더) 안: dst(놓을 곳) · track(펼칠 폴더, 안에 n0~n3) · more(그 밖 폴더 extra개).
function nestedFolders(extra = 0) {
  return [libFolder('up', null, { name: '가상 위 사업', sort_order: 1024 }), libFolder('dst', null, { name: '가상 보관', parent_id: 'up', sort_order: 1024 }),
    libFolder('track', null, { name: '가상 궤도', parent_id: 'up', sort_order: 2048 }),
    ...NEST.map((id, i) => libFolder(id, null, { name: `가상 안쪽 ${i + 1}`, parent_id: 'track', sort_order: 1024 * (i + 1) })),
    ...Array.from({ length: extra }, (_, i) => libFolder('m' + i, null, { name: `가상 더 ${i + 1}`, parent_id: 'up', sort_order: 4096 + 1024 * i }))];
}
// PC HTML 끌기: from 줄을 잡아 to 줄 가운데로. beforeUp(): 놓기 직전(표시가 뜬 뒤) 할 일.
async function dragRow(page, fromSel, toSel, { beforeUp = null } = {}) {
  const a = await namePoint(page.locator(fromSel).first()); // S71-45: 줄 옮기기는 이름 글자를 잡고(S12)
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move(a.x + 4, a.y + 6, { steps: 3 });
  const b = await rectOf(page, toSel);
  await page.mouse.move(b.x, b.y, { steps: 12 });
  await page.mouse.move(b.x + 2, b.y, { steps: 2 });
  if (beforeUp) await beforeUp();
  await page.mouse.up();
}
async function oneNested(page, extra = 0) {
  const r = await bootLibrary(page, 1280, { folders: nestedFolders(extra), items: [], docs: [libDoc('d-1', null)], group: '폴더', init: { viewPrefs: { library_two: false } } });
  await treeEnter(page.locator('#libraryFolderNav [data-lu-nav="up"]'));
  const head = id => `#documentList details[data-lu-node="f:${id}"] > summary`;
  await expect(page.locator(head('track'))).toBeVisible();
  return { ...r, head };
}
async function twoNested(page, extra = 0) {
  const r = await bootLibrary(page, 1280, { folders: nestedFolders(extra), items: [], docs: [libDoc('d-1', null)], group: '폴더', init: { viewPrefs: null } });
  const pane = '#documentList [data-lu-pane-i="1"]';
  await page.locator(`${pane} [data-lu-nav="up"]`).click({ button: 'right' });
  await page.locator('#luFolderMenu [data-lu-folder-action="enter"]').click();
  await expect(page.locator(`${pane} .lu-pane-here`)).toHaveText('가상 위 사업');
  return { ...r, pane, head: id => `${pane} .ft-row:has(> [data-lu-nav="${id}"])` };
}
// 마지막 안쪽 줄(n3) 아래 빈 곳에서 n0 가운데까지 위로 끈다(처음 고르면 위 막대가 나타나 줄이 내려가므로 끝점을 다시 잰다).
async function marqueeUp(page, head, from) {
  await page.mouse.move(from.x, from.y); await page.mouse.down();
  await page.mouse.move(from.x + 6, from.y - 8, { steps: 3 });
  await expect(page.locator('.marquee-box')).toBeVisible();
  let t = await rectOf(page, head('n0')); await page.mouse.move(from.x + 20, t.y, { steps: 8 });
  await page.waitForTimeout(80);
  t = await rectOf(page, head('n0')); await page.mouse.move(from.x + 24, t.y, { steps: 3 });
  await page.mouse.up();
  await expect(page.locator('.marquee-box')).toHaveCount(0);
}
test('S4 자료실 한 칸 PC 1280: 위 폴더 펼침 → 안쪽 폴더 4개 사각형 = 4개 골라짐 → 끌어 다른 폴더에 놓기 = 4개 모두 그 안', async ({ page }) => {
  test.setTimeout(60000);
  const { s, errors, head } = await oneNested(page);
  await page.locator(head('track')).click();
  for (const id of NEST) await expect(page.locator(head(id))).toBeVisible();
  const card = await rectOf(page, '#libraryListCard'), list = await rectOf(page, '#documentList');
  expect(await page.evaluate(() => innerHeight)).toBeGreaterThan(card.bottom + 40);
  await marqueeUp(page, head, { x: list.x, y: card.bottom + 24 });
  await expect(page.locator('#librarySelectCount')).toHaveText('폴더 4 선택됨');
  for (const id of NEST) await expect(page.locator(head(id))).toHaveClass(/lu-folder-picked/);
  await expect(page.locator(head('track'))).not.toHaveClass(/lu-folder-picked/);
  await dragRow(page, head('n1'), head('dst'));
  await expect.poll(() => NEST.map(id => parentIs(s, id))).toEqual(NEST.map(() => 'dst'));
  await expect(page.locator('#libraryFolderStatusLine')).toContainText('옮겼어요 폴더 4개 → 가상 보관 폴더');
  expect(errors).toEqual([]);
});
test('S4 자료실 두 칸 PC 1280: 칸 안 위 폴더 펼침 → 안쪽 폴더 4개 사각형 = 4개 골라짐 → 끌어 다른 폴더에 놓기 = 4개 모두 그 안', async ({ page }) => {
  test.setTimeout(60000);
  const { s, errors, pane, head } = await twoNested(page);
  await page.locator(`${pane} [data-lu-nav="track"]`).click();
  for (const id of NEST) await expect(page.locator(head(id))).toBeVisible();
  const list = await rectOf(page, `${pane} .lu-pane-list`), last = await rectOf(page, `${pane} .lu-pane-list .ft-row >> nth=-1`);
  await marqueeUp(page, head, { x: list.x, y: Math.min(list.bottom - 8, last.bottom + 30) });
  await expect(page.locator('#librarySelectCount')).toHaveText('폴더 4 선택됨');
  await dragRow(page, head('n1'), head('dst'));
  await expect.poll(() => NEST.map(id => parentIs(s, id))).toEqual(NEST.map(() => 'dst'));
  await expect(page.locator('#libraryFolderStatusLine')).toContainText('옮겼어요 폴더 4개 → 가상 보관 폴더');
  expect(errors).toEqual([]);
});
// 'up' 안: track(펼칠 폴더 — 안에 dst(놓을 곳, 닫힌 채 안에 폴더 하나) · n0~n3) · m0~m4. 안쪽 4개 + m 5개 = 9개를 사각형 하나로 고른다.
function nineFolders() {
  return [libFolder('up', null, { name: '가상 위 사업', sort_order: 1024 }), libFolder('track', null, { name: '가상 궤도', parent_id: 'up', sort_order: 1024 }),
    libFolder('dst', null, { name: '가상 보관', parent_id: 'track', sort_order: 1 }), libFolder('dstc', null, { name: '가상 보관 안', parent_id: 'dst' }),
    ...NEST.map((id, i) => libFolder(id, null, { name: `가상 안쪽 ${i + 1}`, parent_id: 'track', sort_order: 1024 * (i + 1) })),
    ...Array.from({ length: 5 }, (_, i) => libFolder('m' + i, null, { name: `가상 더 ${i + 1}`, parent_id: 'up', sort_order: 4096 + 1024 * i }))];
}
test('D 자료실 한 칸 PC 1280: 폴더 9개 고른 채 한 줄을 끌어 점선이 뜬 폴더에 놓기 = 9개 모두 그 안(탐색기 칸은 오래 머물러도 목록을 다시 그리지 않는다)', async ({ page }) => {
  test.setTimeout(60000);
  const r = await bootLibrary(page, 1280, { folders: nineFolders(), items: [], docs: [libDoc('d-1', null)], group: '폴더', init: { viewPrefs: { library_two: false } } });
  const { s, errors } = r, head = id => `#documentList details[data-lu-node="f:${id}"] > summary`, ids = [...NEST, 'm0', 'm1', 'm2', 'm3', 'm4'];
  await treeEnter(page.locator('#libraryFolderNav [data-lu-nav="up"]'));
  await page.locator(head('track')).click();
  for (const id of [...NEST, 'dst']) await expect(page.locator(head(id))).toBeVisible();
  const card = await rectOf(page, '#libraryListCard'), list = await rectOf(page, '#documentList');
  await marqueeUp(page, head, { x: list.x, y: card.bottom + 24 });
  await expect(page.locator('#librarySelectCount')).toHaveText('폴더 9 선택됨');
  await dragRow(page, head('m4'), head('dst'), { beforeUp: async () => {
    await expect(page.locator(head('dst'))).toHaveClass(/lu-drop-into/);
    // 탐색기 칸의 폴더는 펼치면 목록을 다시 그려 끌던 줄이 사라진다 → 1초 넘게 머물러도 펼치지 않는다(앱 점검 07, library-folders.js). 표시와 놓기는 그대로 그 폴더 안.
    const b = await rectOf(page, head('dst'));
    for (let i = 0; i < 7; i++) { await page.waitForTimeout(200); await page.mouse.move(b.x + 2 + (i % 2), b.y, { steps: 1 }); }
    await expect(page.locator('#documentList details[data-lu-node="f:dst"]')).toHaveJSProperty('open', false);
    await expect(page.locator(head('dst'))).toHaveClass(/lu-drop-into/);
  } });
  await expect.poll(() => ids.map(id => parentIs(s, id))).toEqual(ids.map(() => 'dst'));
  await expect(page.locator('#libraryFolderStatusLine')).toContainText('옮겼어요 폴더 9개 → 가상 보관 폴더');
  expect(errors).toEqual([]);
});
test('D 자료실 두 칸 PC 1280: 폴더 9개 고른 채 한 줄을 끌어 점선이 뜬 폴더에 놓기 = 9개 모두 그 안(순서 바꾸기 아님)', async ({ page }) => {
  test.setTimeout(60000);
  const { s, errors, pane, head } = await twoNested(page, 8);
  const ids = ['track', ...Array.from({ length: 8 }, (_, i) => 'm' + i)];
  for (const id of ids) await page.locator(`${pane} [data-lu-nav="${id}"]`).click({ modifiers: ['Control'] });
  await expect(page.locator('#librarySelectCount')).toHaveText('폴더 9 선택됨');
  // 놓을 줄의 위 끝 가까이(혼자 끌 때는 '그 앞' 자리) — 여럿을 끌 때는 폴더 줄 어디든 안으로(표시 = 점선).
  const a = await rectOf(page, head('m7'));
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 4, a.y + 6, { steps: 3 });
  const b = await rectOf(page, head('dst')), y = b.y - b.h * 0.4;
  await page.mouse.move(b.x, y, { steps: 12 }); await page.mouse.move(b.x + 2, y, { steps: 2 });
  await expect(page.locator(head('dst'))).toHaveClass(/lu-drop-into/);
  await page.mouse.up();
  await expect.poll(() => ids.map(id => parentIs(s, id))).toEqual(ids.map(() => 'dst'));
  await expect(page.locator('#libraryFolderStatusLine')).toContainText('옮겼어요 폴더 9개 → 가상 보관 폴더');
  expect(errors).toEqual([]);
});

// S10(S69-89 UI-고르기모드통일, 2026-11-25 사용자 "선택 가능 화면에서는 폴더 이름을 클릭해도 선택 되게 앞 네모 클릭이 아니라 / 파일에서는 되는데"):
// 고르기 중에는 폴더 줄 이름·그림·빈 곳 어디를 눌러도 그 폴더 고르기·풀기. 펼치기·접기·들어가기는 하지 않는다(⋯만 예외). 고르기가 아닐 때는 T5 그대로.
// 화면마다 돌려줄 것: first·second(폴더 줄), tap(줄), isPicked(줄)·notPicked(줄), opened(줄)(펼쳐졌나), afterHold(꾹 누른 뒤 시계).
async function libraryFolderTap(page, width) {
  const folders = [libFolder('fa', null, { name: '가상 A', sort_order: 1024 }), libFolder('fb', null, { name: '가상 B', sort_order: 2048 })];
  const r = await bootLibrary(page, width, { folders, items: [{ document_id: 'a-1', folder_id: 'fa' }, { document_id: 'a-2', folder_id: 'fb' }], group: '폴더' });
  await page.evaluate(() => window.__KPTU_LIBRARY_UPLOAD_READY__);
  const head = id => page.locator(`#documentList details[data-lu-node="f:${id}"] > summary`).first();
  await expect(head('fb')).toBeVisible();
  return { errors: r.errors, first: head('fa'), second: head('fb'), tap: l => l.tap({ position: { x: 120, y: 12 } }),
    isPicked: l => expect(l).toHaveClass(/lu-(node|folder)-picked/), notPicked: l => expect(l).not.toHaveClass(/lu-(node|folder)-picked/),
    opened: l => l.evaluate(x => x.parentElement.open) };
}
async function notesFolderTap(page, width) {
  const { errors } = await notes(page, width);
  const row = id => page.locator(`#noteRows [data-nx-folder="${id}"]`);
  await expect(row(U(101))).toBeVisible();
  return { errors, first: row(U(100)).locator('.ft-main'), second: row(U(101)).locator('.ft-main'), tap: l => l.tap(),
    afterHold: async () => page.clock.setFixedTime(await page.evaluate(() => Date.now() + 1000)),
    isPicked: l => expect(l.locator('xpath=..')).toHaveClass(/ft-picked/), notPicked: l => expect(l.locator('xpath=..')).not.toHaveClass(/ft-picked/),
    opened: async l => (await l.getAttribute('aria-expanded')) === 'true' };
}
async function filesFolderTap(page, width) {
  const s = await filesTreeRows(page, width);
  return { errors: s.errors, first: s.first, second: s.second, tap: l => l.tap(), isPicked: s.isPicked, notPicked: l => expect(l).not.toHaveClass(/fx-picked/),
    opened: async l => (await l.getAttribute('aria-expanded')) === 'true' };
}
const FOLDER_TAP_SCREENS = [['자료실', libraryFolderTap, [390, 880, 1280]], ['노트', notesFolderTap, [390]], ['파일', filesFolderTap, [390]]];
test.describe('S10 고르기 중 폴더 줄 누르기', () => {
  test.use({ hasTouch: true });
  for (const [name, open, widths] of FOLDER_TAP_SCREENS) for (const width of widths) test(`S10 ${name} ${width}: 고르기 중 폴더 이름 누르기 = 고르기·다시 누르면 풀기, 펼치지 않음`, async ({ page }) => {
    const s = await open(page, width);
    const url = page.url();
    await holdAt(page, s.first);
    await s.afterHold?.();
    await s.isPicked(s.first);
    const was = await s.opened(s.second);
    await s.tap(s.second);
    await s.isPicked(s.second);
    expect(await s.opened(s.second)).toBe(was);
    await s.tap(s.second);
    await s.notPicked(s.second);
    expect(await s.opened(s.second)).toBe(was);
    await s.isPicked(s.first);
    expect(page.url()).toBe(url);
    expect(s.errors).toEqual([]);
  });
});

// S11(S69-89, 사용자 11/25 "선택 가능 모드에서 폰 뒤로가기 버튼 누르면 선택 가능 모드에서 나오게 선택도 취소되고 (지금은 직전 페이지로 가는 듯)"):
// 고르기 중 뒤로가기 한 번 = 고르기 끝 + 고른 것 0개, 주소·화면 그대로(공용 select-mode.js createBackLayer). 고르기가 아닐 때 뒤로가기는 지금처럼 이전 화면.
// 화면 표는 P4의 HOLD_SCREENS(폰 390·폴드 880·PC 1280 손가락)를 그대로 쓴다 — 새 고르기 화면은 거기에 더하면 이 시험도 함께 돈다.
test.describe('S11 고르기 중 뒤로가기', () => {
  test.use({ hasTouch: true });
  for (const [name, open, widths] of HOLD_SCREENS) for (const width of widths) test(`S11 ${name} ${width}: 뒤로가기 한 번 = 고르기 끝·고른 것 0개·화면 그대로, 고르기 아닐 때는 이전 화면`, async ({ page }) => {
    const s = await open(page, width);
    const hold = async l => { await holdAt(page, l); await s.afterHold?.(); };
    const here = () => page.evaluate(() => [location.href, window.KPTURouter?.current]);
    const at = await here();
    await hold(s.first);
    await s.tap(s.second);
    await s.countIs(2);
    await page.goBack();
    await expect(s.bar).toBeHidden();
    expect(await here()).toEqual(at);
    // 다시 고르면 처음부터(앞에 고른 것이 남지 않음).
    await hold(s.first);
    await s.countIs(1);
    await page.goBack();
    await expect(s.bar).toBeHidden();
    expect(await here()).toEqual(at);
    // 고르기가 아닐 때 뒤로가기는 이 화면을 떠난다(앞 기록이 없으면 앱 밖).
    await page.goBack();
    await expect.poll(async () => JSON.stringify(await here().catch(() => null))).not.toBe(JSON.stringify(at));
    expect(s.errors).toEqual([]);
  });
});

// ---------- K1·R2 판 화면(목록이 아닌 곳) — S70-03 노트 보드 ----------
// 고른 것 Delete = 바로 지우고 [되돌리기] 한 번에 모두 돌아온다. 새 판 화면이 생기면 BOARD_SCREENS에 한 줄 더한다.
async function noteBoard(page) {
  const bid = 'bs70003';
  await boardFixture(page, 1280, { bid, seed: [{ id: 'T1', board_id: bid, body: '가 주제', x: 160, y: 380 }, { id: 'T2', board_id: bid, body: '나 주제', x: 360, y: 380 }] });
  return { items: [nbNode(page, '가 주제'), nbNode(page, '나 주제')] };
}
const BOARD_SCREENS = [['노트 보드', noteBoard]];
// I-6 K1 한 규칙: 아래 가지가 있는 상자 하나도 [되돌리기]가 있으니 묻지 않고 바로 지운다(예전 '아래 가지 N개를 삭제할까요?' 확인 창 없앰).
async function noteBoardBranch(page) {
  const bid = 'bs70055';
  await boardFixture(page, 1280, { bid, seed: [{ id: 'T1', board_id: bid, body: '뿌리 주제', x: 300, y: 380 }, { id: 'T2', board_id: bid, body: '딸린 가지', parent_id: 'T1', ord: 1, x: 0, y: 0 }] });
  return { root: nbNode(page, '뿌리 주제'), kid: nbNode(page, '딸린 가지') };
}
const BRANCH_SCREENS = [['노트 보드', noteBoardBranch]];
for (const [name, open] of BRANCH_SCREENS) test(`K1 ${name} PC 1280: 아래 가지가 있는 상자 Delete = 확인 창 없이 바로, [되돌리기]로 가지째 돌아옴`, async ({ page }) => {
  const { root, kid } = await open(page);
  await root.locator('.nb-tx').click();
  await page.keyboard.press('Delete');
  await expect(root).toHaveCount(0);
  await expect(kid).toHaveCount(0);
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect(root).toHaveCount(1);
  await expect(kid).toHaveCount(1);
});
for (const [name, open] of BOARD_SCREENS) test(`K1·R2 ${name} PC 1280: 두 개 골라 Delete = 바로 지움, [되돌리기] 한 번에 둘 다`, async ({ page }) => {
  const { items } = await open(page);
  const a = await nbBox(items[0]), b = await nbBox(items[1]);
  await page.mouse.move(a.x - 16, a.y - 16); await page.mouse.down(); await page.mouse.move(b.x + b.width + 4, b.y + b.height + 4, { steps: 8 }); await page.mouse.up();
  await page.keyboard.press('Delete');
  for (const it of items) await expect(it).toHaveCount(0);
  await page.getByRole('button', { name: '되돌리기' }).click();
  for (const it of items) await expect(it).toHaveCount(1);
});

// ---------- D6 순서 바꾸기 = 끌기만(S70-04 UI-순서는끌기로, 2026-11-25 사용자 "위로 아래로 버튼 이거 불편함. 드래그하는걸로 다 통일해줘") ----------
// ⋯ 메뉴·줄에 순서용 [위로][아래로]가 없다 / 끌어서(PC 마우스·폰 꾹 눌러 끌기) 순서를 바꾸면 서버에 저장돼 새로고침해도 그대로 / 키보드 Alt+↑↓로도 바뀐다.
// 화면마다 {rows(): 줄 locator 목록 선택자, order(), more(id), menu, focus(id), reopen(), writes}를 돌려주는 여는 함수를 ORDER_SCREENS 표에 더한다.
async function notesOrder(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const folders = Array.from({ length: 4 }, (_, i) => ({ id: U(100 + i), workspace_id: 'w', parent_id: null, name: '가상 폴더 ' + i, sort_order: 1024 * (i + 1), created_at: '2026-10-01T00:00:00Z', color: null }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => {
    const req = r.request();
    if (req.method() === 'GET') return r.fulfill({ json: structuredClone(folders) });
    if (req.method() === 'PATCH') { const id = (new URL(req.url()).searchParams.get('id') || '').slice(3), body = req.postDataJSON(), x = folders.find(f => f.id === id); writes.push({ id, body }); Object.assign(x, body); return r.fulfill({ json: [structuredClone(x)] }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  const show = async () => { await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 }); await page.waitForFunction(() => window.KPTURouter?.go); await page.evaluate(() => window.KPTURouter.go('basket')); await chooseBasketKind(page, 'note'); };
  await show();
  const box = width >= 1000 ? '[data-nx-tree]' : '#noteRows';
  const row = id => page.locator(`${box} [data-nx-folder="${id}"]`).first();
  await expect(row(U(100))).toBeVisible();
  return {
    errors, writes, ids: folders.map(f => f.id).sort(), row,
    order: () => page.locator(`${box} [data-nx-folder]`).evaluateAll(els => els.map(el => el.dataset.nxFolder)),
    openMenu: async id => { await openNoteFolderMenu(page, id, { root: box }); return page.locator('#noteDocMenu'); },
    focus: id => row(id).locator('button').first().focus(),
    reopen: async () => { await page.reload(); await show(); await expect(row(U(100))).toBeVisible(); },
  };
}
// NOR1(2026-12-10 사용자 "순서 바꾸고 싶은데"): 폴더 안 노트 — 처음은 수정한 날 순(폴더 정렬 없음). 끌어 놓으면 그 폴더만 내가 정한 순서(서버 함수)로 바뀌고 순서가 남는다.
// 폰은 첫 화면 폴더를 펼친 자리(#noteRows), PC는 그 폴더로 들어간 오른쪽 목록. 노트 ids는 수정한 날 내림 = 이름 차례.
async function notesInFolderOrder(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const F = U(300), folders = [{ id: F, workspace_id: 'w', parent_id: null, name: '가상 폴더', sort_order: 1024, created_at: '2026-10-01T00:00:00Z', color: null, note_sort: null }];
  const notes = ['na', 'nb', 'nc', 'nd'].map((id, i) => { const t = `2026-10-${String(20 - i).padStart(2, '0')}T01:00:00Z`; return { id, workspace_id: 'w', kind: 'note', title: '가상 노트 ' + id, raw_text: '본문', occurred_at: t, created_at: t, updated_at: t, archived_at: null, ai_export_allowed: true, attachments: [], metadata: { folder_id: F, folder: '가상 폴더' } }; });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const req = r.request(), q = new URL(req.url()).searchParams, pick = x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'));
    if (req.method() === 'GET') return r.fulfill({ json: notes.filter(pick).map(x => structuredClone(x)) });
    if (req.method() === 'PATCH') { const body = req.postDataJSON(), hit = notes.filter(pick); writes.push({ id: (q.get('id') || '').slice(3), body }); hit.forEach(x => Object.assign(x, structuredClone(body))); return r.fulfill({ json: hit.map(x => structuredClone(x)) }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_note_folder_set_sort', r => { const b = r.request().postDataJSON(); folders[0].note_sort = b.p_sort; return r.fulfill({ json: { ok: true, id: b.p_id, note_sort: b.p_sort } }); });
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  const row = id => page.locator(`#noteRows [data-nx-note="${id}"]`).first();
  const open = async () => {
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 }); await page.waitForFunction(() => window.KPTURouter?.go); await page.evaluate(() => window.KPTURouter.go('basket')); await chooseBasketKind(page, 'note');
    // 다 그려짐(STAB-노트폴더끌기시험과 같은 표시): 휴지통 줄 수가 나온 뒤에야 줄 자리가 더 바뀌지 않는다 — 그 전에 끌면 다시 그려져 끌기가 끊긴다.
    await expect(page.locator('[data-nx-trash-item] .ft-num')).toHaveCount(1);
    // PC 처음 오른쪽은 '최근' 줄(놓을 곳 아님, 같은 노트 줄이 보인다)이라 늘 그 폴더로 들어간다. 폰은 펼친 채 다시 열리면 그대로.
    if (width < 1000 && await row('na').isVisible()) return;
    if (width >= 1000) { await enterNoteFolder(page, F, { root: '[data-nx-tree]' }); }
    else await page.locator(`#noteRows [data-nx-folder="${F}"] .ft-name`).first().tap();
    await expect(row('na')).toBeVisible();
  };
  await open();
  return {
    errors, writes, ids: notes.map(n => n.id), row, folders,
    // 요청 3885: 화면이 먼저 바뀌고 서버는 뒤에서 쓴다 — 새로 열기 전에 서버에 들어간 순서를 본다.
    saved: () => folders[0].note_sort === 'manual' ? notes.slice().sort((a, b) => (a.metadata.order ?? 0) - (b.metadata.order ?? 0)).map(n => n.id) : null,
    order: () => page.locator('#noteRows [data-nx-note]').evaluateAll(els => els.map(el => el.dataset.nxNote)),
    openMenu: async id => { const b = page.locator(`#noteRows [data-note-row-more="${id}"]`).first(); if (await b.count()) await b.click(); else await row(id).click({ button: 'right' }); await expect(page.locator('#noteDocMenu')).toBeVisible(); return page.locator('#noteDocMenu'); },
    // 다시 연 직후 목록이 한 번 더 그려질 수 있어(같은 모양, 줄 요소만 새로) 초점이 그 줄 단추에 실제로 있는지 확인한 뒤 키를 누른다.
    focus: async id => { const b = () => row(id).locator('button').first(); await expect(async () => { await b().focus(); await expect(b()).toBeFocused({ timeout: 300 }); }).toPass({ timeout: 5000 }); },
    reopen: async () => { await page.reload(); await open(); },
  };
}
const ORDER_SCREENS = [['노트 폴더', notesOrder], ['노트 폴더 안 노트', notesInFolderOrder]];
for (const [name, open] of ORDER_SCREENS) for (const width of [390, 1280]) test.describe(`D6 ${name} ${width}`, () => {
  if (width < 1000) test.use({ hasTouch: true });
  test(`D6 ${name} ${width}: ⋯ 메뉴에 위로·아래로 없음, 끌어서 순서 바꾸기(새로고침해도 그대로), Alt+↑↓`, async ({ page }) => {
    const s = await open(page, width);
    const [a, b, c, d] = s.ids;
    expect(await s.order()).toEqual([a, b, c, d]);
    for (const id of s.ids) {
      const menu = await s.openMenu(id);
      await expect(menu.locator('button, [role="menuitem"]', { hasText: /^\s*(위로|아래로|↑|↓)\s*$/ })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
    }
    // 끌기: 마지막 줄(d)을 첫 줄(a) 윗부분(위 25% 안)에 놓는다 → d가 맨 앞.
    const to = await s.row(a).boundingBox(), from = await s.row(d).boundingBox();
    const target = { x: to.x + Math.min(60, to.width / 2), y: to.y + to.height * 0.1 };
    if (width < 1000) {
      await page.waitForTimeout(700);
      await touchDrag(page, { x: from.x + Math.min(60, from.width / 2), y: from.y + from.height / 2 }, target, { hold: 650 });
    } else {
      await page.mouse.move(from.x + 60, from.y + from.height / 2); await page.mouse.down();
      await page.mouse.move(from.x + 70, from.y + from.height / 2 + 6, { steps: 3 });
      await page.mouse.move(target.x, target.y, { steps: 8 }); await page.mouse.up();
    }
    await expect.poll(s.order).toEqual([d, a, b, c]);
    if (s.saved) await expect.poll(s.saved).toEqual([d, a, b, c]);
    await s.reopen();
    await expect.poll(s.order).toEqual([d, a, b, c]);
    // 키보드: 초점 둔 줄에서 Alt+↓ = 한 칸 아래, Alt+↑ = 한 칸 위(눈에 보이는 단추 없이).
    await s.focus(a);
    await page.keyboard.press('Alt+ArrowDown');
    await expect.poll(s.order).toEqual([d, b, a, c]);
    await s.focus(c);
    await page.keyboard.press('Alt+ArrowUp');
    await expect.poll(s.order).toEqual([d, b, c, a]);
    if (s.saved) await expect.poll(s.saved).toEqual([d, b, c, a]);
    await s.reopen();
    await expect.poll(s.order).toEqual([d, b, c, a]);
    expect(s.errors).toEqual([]);
  });
});

// ---------- S5·K1·K2 목록 공용 키(UI-목록공용키 S70-18, docs/qa/folder-tree-audit-20261125.md N2·N3·N4) ----------
// 공용 부품 app/select-keys.js: 목록 줄에 커서를 두고 Ctrl+A = 그 목록 전체 고르기(화면 글자 전체가 아님), Delete = 그 화면 [삭제](확인 창·되돌리기 알림 그대로),
// F2 = 고른 줄, 없으면 커서 줄 이름 바꾸기. K1 언제 묻나(I-6): [되돌리기]가 있으면 확인 없이 바로, 없으면 확인 창(select-keys.js confirmDelete). 글 쓰는 칸 안 Ctrl+A·Delete는 글자 동작 그대로. 새 목록 화면은 KEY_SCREENS에 한 줄 더한다.
// 화면마다 돌려줄 것: rows(목록 줄 locator), focus(i)(i번째 줄에 커서), picked()(고른 줄 수), total(줄 수), pickTwo()(두 줄 고르기),
// renameOpen(i)(이름 칸이 i번째 줄 이름으로 열렸나), field(글 쓰는 칸), id(i)(줄 열쇠), deleteOne(id)·deleteMany()(Delete 뒤 확인 창·되돌리기 확인).
const textSelected = page => page.evaluate(() => String(window.getSelection?.() || '').trim().length);
const askShown = page => page.locator('.kptu-ask').filter({ visible: true });
async function keyLibrary(page) {
  const docs = ['가', '나', '다', '라'].map((n, i) => libDoc('k' + i, null, { title: '가상 ' + n + ' 자료', file_name: 'k' + i + '.pdf' }));
  const { errors } = await bootLibrary(page, 1280, { folders: [], items: [], docs, init: { deletes: [] } });
  await page.evaluate(() => window.__KPTU_LIBRARY_UPLOAD_READY__);
  for (const d of docs) await revealLibraryRow(page, d.id);
  const rows = page.locator('#documentList .lu-row[data-lu-document]').filter({ visible: true });
  await expect(rows).toHaveCount(4);
  return { errors, rows, total: 4,
    focus: i => rows.nth(i).focus(),
    picked: () => page.locator('#documentList .lu-row.lu-picked').count(),
    pickTwo: async () => { await rows.nth(0).click({ modifiers: ['Control'] }); await rows.nth(1).click({ modifiers: ['Control'] }); await expect(page.locator('#documentList .lu-row.lu-picked')).toHaveCount(2); },
    renameOpen: async i => { const input = rows.nth(i).locator('.lu-rename-input'); await expect(input).toBeFocused(); await expect(input).toHaveValue(/가상 . 자료/); await input.press('Escape'); },
    field: screenFindLocator(page), // S70-54: 화면 안 찾기 칸 대신 맨 위 칸이 겸함(옛 #documentSearch)
    id: i => rows.nth(i).getAttribute('data-lu-document'),
    // TRASH-자료실자료 ③: 지우기 = 휴지통으로. 되돌리기 알림은 휴지통 공용(basket-record-delete.js offerUndoNotice)이라 노트·저장한 글과 같다.
    deleteOne: async id => {
      await expect(page.locator(`#documentList [data-lu-document="${id}"]`)).toHaveCount(0);
      await expect(askShown(page)).toHaveCount(0);
      await page.locator('[data-undo-notice] [data-undo-action]').click();
      await expect(page.locator(`#documentList [data-lu-document="${id}"]`)).toHaveCount(1);
    },
    deleteMany: async () => {
      // K1 한 규칙(I-6): 여럿도 [되돌리기]가 있으니 묻지 않는다.
      await expect(rows).toHaveCount(2);
      await expect(askShown(page)).toHaveCount(0);
      await page.locator('[data-undo-notice] [data-undo-action]').click();
      await expect(rows).toHaveCount(4);
    } };
}
async function keyNotes(page, width = 1280) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const note = (id, title) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 본문', occurred_at: '2026-10-10T01:00:00Z', created_at: '2026-10-10T01:00:00Z', updated_at: '2026-10-1' + id.slice(-1) + 'T01:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: {} });
  const rowsData = [note('n1', '가상 가 노트'), note('n2', '가상 나 노트'), note('n3', '가상 다 노트')];
  // 노트 휴지통 길(K1 한 규칙 I-6: 한 개 지우기는 [되돌리기]가 있어 묻지 않음) — DELETE는 휴지통 흉내로, 되돌리면 다시 목록에.
  const trash = await noteTrash(page, SB);
  trash.onRestore = n => { const { link_count, deleted_at, ...back } = n; rowsData.push(back); };
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const pick = x => !q.get('id') || 'eq.' + x.id === q.get('id');
    if (req.method() === 'GET') return r.fulfill({ json: structuredClone(rowsData.filter(pick)) });
    if (req.method() === 'DELETE') { for (const x of rowsData.filter(pick)) { rowsData.splice(rowsData.indexOf(x), 1); trash.take(x, 0); } return r.fulfill({ json: [] }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  if (width >= 600) await treeEnter(page.locator('[data-nx-tree] [data-nx-open]').first()); // 왼쪽 나무 '폴더 없음' = 오른쪽에 노트 3개
  const rows = page.locator('#noteRows [data-nx-note]').filter({ visible: true });
  await expect(rows).toHaveCount(3);
  return { errors, rows, total: 3,
    focus: i => rows.nth(i).locator('[data-note-row]').focus(),
    picked: () => page.locator('#noteRows [data-nx-note].nx-picked').count(),
    pickTwo: async () => { await openNoteRowMenu(page, await rows.nth(0).getAttribute('data-nx-note'), { root: '#noteRows' }); await page.locator('#noteDocMenu [data-nx-select]').click(); await rows.nth(1).locator('[data-note-row]').click(); await expect(page.locator('#noteRows .nx-picked')).toHaveCount(2); await rows.nth(1).locator('[data-note-row]').focus(); },
    renameOpen: async () => { const input = page.locator('[data-note-title-input]'); await expect(input).toBeFocused(); await expect(input).toHaveValue(/가상 . 노트/); },
    field: screenFindLocator(page), // S70-54: 맨 위 칸(옛 [data-note-search])
    id: i => rows.nth(i).getAttribute('data-nx-note'),
    deleteOne: async id => {
      await expect(page.locator(`#noteRows [data-nx-note="${id}"]`)).toHaveCount(0);
      await expect(askShown(page)).toHaveCount(0); // 되돌리기가 있으니 묻지 않는다
      await page.locator('[data-undo-notice] [data-undo-action]').click(); // 노트 휴지통 길의 되돌리기 알림(basket-record-delete.js offerUndoNotice)
      await expect(rows).toHaveCount(3);
    },
    // 여럿은 노트마다 알림이 덮여 끝에 [되돌리기]가 남지 않는다 → 확인 창.
    deleteMany: async () => { await expect(page.locator('.kptu-ask-text')).toHaveText('노트 2개를 삭제할까요?'); await page.keyboard.press('Escape'); await expect(rows).toHaveCount(3); } };
}
async function keyFiles(page) {
  const { errors } = await startFiles(page, 1280);
  await openFiles(page, 1280);
  await treeGo(page, 'od');
  await enterRow(page, page.locator('#filesRoot [data-fx-list] [data-fx-row="od:OD!1"]'));
  const rows = page.locator('#filesRoot [data-fx-list] [data-fx-row]').filter({ visible: true });
  await expect(page.locator('#filesRoot [data-fx-list] [data-fx-row="od:OD!11"]')).toBeVisible();
  const total = await rows.count();
  return { errors, rows, total,
    focus: i => rows.nth(i).focus(),
    picked: () => page.locator('#filesRoot [data-fx-list] [data-fx-row][aria-selected="true"], #filesRoot [data-fx-list] [data-fx-row].fx-picked').count(),
    pickTwo: async () => { await rows.nth(1).click({ modifiers: ['Control'] }); await rows.nth(2).click({ modifiers: ['Control'] }); },
    renameOpen: async () => { await expect(askShown(page).locator('.kptu-ask-field')).toBeVisible(); await expect(askShown(page).locator('.kptu-ask-field')).toHaveValue(/가짜/); await page.keyboard.press('Escape'); },
    field: screenFindLocator(page), // S70-57: 맨 위 칸 '파일에서 찾기'(옛 [data-fx-search])
    id: i => rows.nth(i).getAttribute('data-fx-row'),
    // [파일] 휴지통 보내기는 [되돌리기]가 없다 → 하나·여럿 모두 확인 창(K1 한 규칙 I-6).
    deleteOne: async () => { await expect(askShown(page)).toBeVisible(); await expect(page.locator('.kptu-ask-text')).toContainText('휴지통'); await page.keyboard.press('Escape'); },
    deleteMany: async () => { await expect(page.locator('.kptu-ask-text')).toContainText('2개'); await page.keyboard.press('Escape'); } };
}
const KEY_SCREENS = [['자료실', keyLibrary], ['노트', keyNotes], ['파일', keyFiles]];
for (const [name, open] of KEY_SCREENS) test(`S5 ${name} PC 1280: Ctrl+A = 목록 전체`, async ({ page }) => {
  const s = await open(page);
  await s.focus(1);
  await page.keyboard.press('Control+a');
  await expect.poll(s.picked).toBe(s.total);
  expect(await textSelected(page), '화면 글자 전체가 골라지지 않는다').toBe(0);
  expect(s.errors).toEqual([]);
});
// ---------- S2·S3·S4 노트 목록(LIST-DRAG, 요청 #3658 — 노트 주간 점검 #3622 발견 2·3): [파일]·자료실과 같은 규칙 ----------
// PC 마우스 Ctrl+클릭 = 하나씩 더하기·빼기(노트를 열지 않음), Shift+클릭 = 범위, 줄의 이름 글자 밖(날짜 칸)·목록 빈 곳에서 끌기 = 사각형(공용 marquee-select.js).
const noteDocOpen = page => new URL(page.url()).searchParams.has('doc');
test('S3 노트 PC 1280: Ctrl+클릭 = 하나씩 더하기·빼기, 노트는 열리지 않는다', async ({ page }) => {
  const s = await keyNotes(page);
  await s.rows.nth(0).locator('[data-note-row]').click({ modifiers: ['Control'] });
  await expect.poll(s.picked).toBe(1);
  await expect(page.locator('[data-nx-select-bar]')).toBeVisible();
  await s.rows.nth(2).locator('[data-note-row]').click({ modifiers: ['Control'] });
  await expect.poll(s.picked).toBe(2);
  await s.rows.nth(0).locator('[data-note-row]').click({ modifiers: ['Control'] });
  await expect.poll(s.picked).toBe(1);
  await expect(page.locator('#noteRows [data-nx-note].nx-picked')).toHaveAttribute('data-nx-note', await s.id(2));
  expect(noteDocOpen(page), 'Ctrl+클릭은 노트를 열지 않는다').toBe(false);
  expect(s.errors).toEqual([]);
});
test('S2 노트 PC 1280: Ctrl+클릭 뒤 Shift+클릭 = 그 사이 줄까지 모두', async ({ page }) => {
  const s = await keyNotes(page);
  await s.rows.nth(0).locator('[data-note-row]').click({ modifiers: ['Control'] });
  await expect.poll(s.picked).toBe(1);
  await s.rows.nth(2).locator('[data-note-row]').click({ modifiers: ['Shift'] });
  await expect.poll(s.picked).toBe(3);
  expect(await textSelected(page), 'Shift+클릭이 화면 글자를 칠하지 않는다').toBe(0);
  expect(noteDocOpen(page)).toBe(false);
  expect(s.errors).toEqual([]);
});
test('S4·S12 노트 PC 1280: 줄 날짜 칸에서 위로 끌면 사각형, 닿은 줄 모두 고르기 · Esc면 처음으로', async ({ page }) => {
  const s = await keyNotes(page);
  const date = await s.rows.nth(2).locator('time').boundingBox(), top = await s.rows.nth(0).boundingBox();
  await page.mouse.move(date.x + date.width / 2, date.y + date.height / 2);
  await page.mouse.down();
  await page.mouse.move(date.x - 20, top.y + 4, { steps: 10 });
  await expect(page.locator('.marquee-box')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('.marquee-box')).toHaveCount(0);
  await expect.poll(s.picked).toBe(3);
  await expect(page.locator('[data-nx-select-bar]')).toContainText('3');
  expect(noteDocOpen(page)).toBe(false);
  // 끄는 중 Esc = 처음 고른 것(3개) 그대로.
  await page.mouse.move(date.x + date.width / 2, date.y + date.height / 2);
  await page.mouse.down();
  await page.mouse.move(date.x - 20, date.y - 2, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.marquee-box')).toHaveCount(0);
  expect(s.errors).toEqual([]);
});
test('S4 노트 PC 1280: 목록 아래 빈 곳에서 위로 끌어도 사각형 · 이름 글자를 잡고 끌면 사각형이 아니다', async ({ page }) => {
  const s = await keyNotes(page);
  const last = await s.rows.nth(2).boundingBox(), first = await s.rows.nth(1).boundingBox();
  await page.mouse.move(last.x + last.width * 0.6, last.y + last.height + 16);
  await page.mouse.down();
  await page.mouse.move(last.x + last.width * 0.5, first.y + 4, { steps: 10 });
  await expect(page.locator('.marquee-box')).toBeVisible();
  await page.mouse.up();
  // 고르기 막대가 나타나 목록이 밀려도 시작점은 처음 누른 자리에 붙어 있다(공용 부품) — 닿은 줄은 2개 이상.
  await expect.poll(s.picked).toBeGreaterThanOrEqual(2);
  await expect(page.locator(`#noteRows [data-nx-note="${await s.id(1)}"]`)).toHaveClass(/nx-picked/);
  await expect(page.locator(`#noteRows [data-nx-note="${await s.id(2)}"]`)).toHaveClass(/nx-picked/);
  // 이름 글자 위에서 누르고 움직이면 줄 끌기(HTML 끌기) 쪽 — 사각형은 그리지 않는다.
  const name = await s.rows.nth(0).locator('.basket-title-text').boundingBox();
  await page.mouse.move(name.x + 4, name.y + name.height / 2);
  await page.mouse.down();
  await page.mouse.move(name.x + 4, name.y + 40, { steps: 6 });
  await expect(page.locator('.marquee-box')).toHaveCount(0);
  await page.mouse.up();
  expect(s.errors).toEqual([]);
});
test('S3 노트 폰 412: 줄 누르기 = 노트 열기 그대로(손가락은 꾹 누르기로 고름)', async ({ page }) => {
  const s = await keyNotes(page, 412);
  await s.rows.nth(0).locator('[data-note-row]').click();
  await expect.poll(() => noteDocOpen(page)).toBe(true);
  expect(await page.locator('#noteRows [data-nx-note].nx-picked').count()).toBe(0);
  expect(s.errors).toEqual([]);
});
// K1 노트(LIST-DRAG 요청 3658 ⑤ — 노트 주간 점검 #3622 발견 5): 줄 메뉴 [삭제]·열린 노트 ⋯ [삭제]도 Delete 키와 같은 길 — 묻지 않고 휴지통 + [되돌리기].
for (const width of [1280, 412]) test(`K1 노트 ${width}: 줄 메뉴 [삭제]·열린 노트 ⋯ [삭제] = Delete 키와 같은 길(묻지 않고 되돌리기)`, async ({ page }) => {
  const s = await keyNotes(page, width);
  const rowMenu = async id => { const more = page.locator(`#noteRows [data-note-row-more="${id}"]`); if (await more.count()) await more.click(); else await page.locator(`#noteRows [data-nx-note="${id}"] [data-note-row]`).click({ button: 'right', position: { x: 8, y: 8 } }); };
  const a = await s.id(0);
  await rowMenu(a);
  await page.locator('#noteDocMenu [data-note-delete]').click();
  await s.deleteOne(a);
  // 열린 노트 ⋯ [삭제]
  const b = await s.id(1);
  await page.locator(`#noteRows [data-nx-note="${b}"] [data-note-row]`).click();
  await expect.poll(() => noteDocOpen(page)).toBe(true);
  await page.locator('[data-note-detail] [data-note-more]').filter({ visible: true }).first().click();
  await page.locator('#noteDocMenu [data-note-delete]').click();
  await expect.poll(() => noteDocOpen(page)).toBe(false);
  await s.deleteOne(b);
  expect(s.errors).toEqual([]);
});
for (const [name, open] of KEY_SCREENS) test(`K1 ${name} PC 1280: Delete = 고른 것 지우기(되돌리기 있으면 바로·없으면 확인 창)`, async ({ page }) => {
  const s = await open(page);
  // 커서만 둔 줄 하나: 그 화면 ⋯ [삭제]와 같은 길.
  const id = await s.id(1);
  await s.focus(1);
  await page.keyboard.press('Delete');
  await s.deleteOne(id);
  // 고른 둘: 선택 막대 [삭제]와 같은 길(한 번 묻기).
  await s.pickTwo();
  await page.keyboard.press('Delete');
  await s.deleteMany();
  expect(s.errors).toEqual([]);
});
for (const [name, open] of KEY_SCREENS) test(`F2 ${name} PC 1280: 커서 줄 이름 바꾸기`, async ({ page }) => {
  const s = await open(page);
  await s.focus(1);
  await page.keyboard.press('F2');
  await s.renameOpen(1);
  expect(s.errors).toEqual([]);
});
for (const [name, open] of KEY_SCREENS) test(`S5·K1 ${name} PC 1280: 글 칸 안 Ctrl+A·Delete는 글자 동작 그대로`, async ({ page }) => {
  const s = await open(page);
  await s.field.fill('가상');
  await s.field.focus();
  await page.keyboard.press('Control+a');
  expect(await s.field.evaluate(el => [el.selectionStart, el.selectionEnd])).toEqual([0, 2]);
  expect(await s.picked()).toBe(0);
  await page.keyboard.press('Delete');
  await expect(s.field).toHaveValue('');
  await expect(askShown(page)).toHaveCount(0);
  expect(await s.picked()).toBe(0);
  expect(s.errors).toEqual([]);
});

// ---------- C7 읽는 글 칸 오른쪽 클릭 = 앱 메뉴(S70-27, docs/design/standard-interactions.md 12절 C7) ----------
// 화면 표는 helpers/read-ctx-screens.mjs READ_CTX_SCREENS 한 곳(context-menu-audit.spec.mjs와 함께 씀) — 글을 읽는 화면이 생기면 거기 한 줄 더한다.
// 글·제목 위 우클릭 = 그 글의 메뉴, 바깥 상자의 빈자리 메뉴([새 노트]·[새 폴더]…)는 절대 뜨지 않는다. 글은 끌어 고를 수 있다(빈 곳 사각형이 삼키지 않음).
for (const s of READ_CTX_SCREENS) test(`C7 ${s.name} PC 1280: 읽는 글 우클릭은 그 글의 메뉴(빈자리 메뉴 아님)`, async ({ page }) => {
  const { errors } = await s.open(page);
  await page.evaluate(() => { window.__ctx = []; window.addEventListener('contextmenu', e => setTimeout(() => window.__ctx.push(e.defaultPrevented))); });
  for (const sel of s.spots) {
    const el = page.locator(sel).first();
    await el.scrollIntoViewIfNeeded();
    const b = await el.boundingBox();
    await page.evaluate(() => { window.__ctx.length = 0; });
    await page.mouse.click(b.x + Math.min(30, b.width / 2), b.y + Math.min(12, b.height / 2), { button: 'right' });
    await expect.poll(() => page.evaluate(() => window.__ctx.length), sel).toBe(1);
    expect(await page.evaluate(() => window.__ctx[0]), sel).toBe(s.want === 'app');
    if (s.want === 'app') await expect.poll(async () => (await shownMenuLabels(page)).length, sel).toBeGreaterThan(0);
    const got = await shownMenuLabels(page);
    for (const no of s.never) expect(got, `${sel} 빈자리 메뉴 아님`).not.toContain(no);
    if (s.first) expect(got[0], sel).toBe(s.first);
    if (s.has) expect(got, sel).toContain(s.has);
    await page.keyboard.press('Escape');
    await expect.poll(() => shownMenuLabels(page)).toEqual([]);
  }
  expect(errors).toEqual([]);
});

// ---------- [파일] 고르기·끌기(S70-30 FILES-선택드래그, 사용자 11/24 20:08 "파일에 선택 만들어줘." / "드래그도 안되네;") ----------
// 자료실·노트와 같은 규칙: 줄 ⋯·우클릭 메뉴 첫 묶음 맨 위 [선택] = 그 줄을 고른 채 고르기 막대(공용 holdPick),
// 빈 곳에서 끌면 사각형으로 여러 줄 고르기(공용 marquee-select.js, S4), 여러 줄을 끌어 폴더에 놓으면 고른 것 전부 옮김(D 끌어 놓기).
// 새 탐색기 목록이 생기면 FILE_PICK_SCREENS에 한 줄 더한다. 이름은 지어낸 것, 가짜 서버.
async function filesPick(page, width, two) {
  const { errors, server } = await startFiles(page, width);
  await openFiles(page, width, { two });
  if (two) await setFilesView(page, 'two');
  if (two) {
    await expect(page.locator('#filesRoot [data-fx-pane-i="1"]')).toHaveCount(1);
    await page.locator('#filesRoot [data-fx-pane-i="0"] [data-fx-list] [data-fx-row="od:OD!1"]').click(); // 그 자리 펼치기
  } else await treeEnter(page.locator('#filesRoot [data-fx-tree] [data-fx-fold="od:OD!1"] .ft-main').first());
  const list = page.locator('#filesRoot [data-fx-pane-i="0"] [data-fx-list]');
  await expect(list.locator('[data-fx-row="od:OD!11"]')).toBeVisible();
  const row = id => list.locator(`[data-fx-row="od:${id}"]`);
  return { errors, server, list, row, picked: () => list.locator('[data-fx-row].fx-picked').evaluateAll(a => a.map(x => x.dataset.fxRow).sort()),
    bar: page.locator('#filesRoot [data-fx-bar]'), moves: () => server.calls.filter(c => c.what === 'edge' && c.action === 'move').map(c => c.body) };
}
const FILE_PICK_SCREENS = [['파일 한 칸', w => (page => filesPick(page, w, false))], ['파일 두 칸', w => (page => filesPick(page, w, true))]];
for (const [name, opener] of FILE_PICK_SCREENS) test.describe(`${name} PC 1280 고르기·끌기`, () => {
  test(`S0 ${name} 1280: 줄 우클릭·⋯ 메뉴 맨 위 [선택] → 그 줄 고른 채 고르기 막대`, async ({ page }) => {
    const s = await opener(1280)(page);
    await s.row('OD!11').click({ button: 'right' });
    const menu = page.locator('#rowMenu');
    await expect(menu.locator('button:visible').first()).toHaveText('선택');
    await menu.getByRole('button', { name: '선택', exact: true }).click();
    await expect(menu).toBeHidden();
    await expect.poll(s.picked).toEqual(['od:OD!11']);
    await expect(s.bar).toBeVisible();
    await expect(s.bar).toContainText('1');
    // 폴더 줄은 [이 폴더로 들어가기] 다음(T5 첫 줄 그대로), 다른 줄 [선택]은 더하기(풀지 않음 — holdPick).
    await s.row('OD!10').click({ button: 'right' });
    await expect(menu.locator('button:visible').nth(0)).toHaveText('이 폴더로 들어가기');
    await expect(menu.locator('button:visible').nth(1)).toHaveText('선택');
    await page.keyboard.press('Escape');
    await s.row('OD!13').click({ button: 'right' });
    await menu.getByRole('button', { name: '선택', exact: true }).click();
    await expect.poll(s.picked).toEqual(['od:OD!11', 'od:OD!13']);
    expect(s.moves()).toEqual([]);
    expect(s.errors).toEqual([]);
  });
  test(`S4 ${name} 1280: 목록 아래 빈 곳에서 위로 끌면 사각형, 닿은 줄 여러 개 고르기 · Esc면 그대로`, async ({ page }) => {
    const s = await opener(1280)(page);
    const rows = s.list.locator('[data-fx-row]');
    const last = await rows.last().boundingBox(), first = await s.row('OD!13').boundingBox();
    const x = last.x + last.width * 0.6;
    await page.mouse.move(x, last.y + last.height + 24);
    await page.mouse.down();
    await page.mouse.move(x - 30, first.y + 4, { steps: 10 });
    await expect(page.locator('.marquee-box')).toBeVisible();
    await page.mouse.up();
    await expect(page.locator('.marquee-box')).toHaveCount(0);
    const got = await s.picked();
    expect(got.length).toBeGreaterThanOrEqual(3);
    expect(got).toEqual(expect.arrayContaining(['od:OD!11', 'od:OD!12', 'od:OD!13']));
    await expect(s.bar).toBeVisible();
    await expect(s.bar).toContainText(String(got.length));
    // 끄는 중 Esc = 처음 고른 것으로(사각형 취소).
    await page.mouse.move(x, last.y + last.height + 24);
    await page.mouse.down();
    await page.mouse.move(x - 30, first.y + 4, { steps: 6 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(page.locator('.marquee-box')).toHaveCount(0);
    expect(s.moves()).toEqual([]);
    expect(s.errors).toEqual([]);
  });
  // STAB-파일끌기회귀(S70-80, 사용자 11/26 09:15 "이 종류 바깥부분부터 드래그해서 선택하려고하는데 이게 안돼"): 칸 너비를 줄여 종류 칸 오른쪽에 빈 자리가 생긴 표에서
  // ① 줄의 종류 칸 오른쪽 빈 자리 ② [파일] 목록 아래 빈 자리(목록이 짧을 때 — 칸이 창 끝까지 차서 칸 안) ③ 화면 오른쪽 바깥 여백 — 어디서 시작해도 사각형으로 고른다(자료실과 같은 규칙).
  for (const [spot, from] of [
    ['종류 칸 오른쪽 빈 자리', async (page, s) => { const last = await s.row('OD!12').boundingBox(), kind = await s.row('OD!12').locator('.fx-kind').boundingBox(); expect(last.x + last.width - (kind.x + kind.width)).toBeGreaterThan(40); return { x: kind.x + kind.width + 24, y: last.y + last.height / 2 }; }],
    // UI-두칸높이(S71-60): 목록 칸이 창 아래 끝까지 차므로 '화면 아래 바탕'은 칸 안 마지막 줄 아래 빈 자리다.
    ['목록 아래 빈 자리', async page => { const l = await page.locator('#filesRoot [data-fx-pane-i="0"]').boundingBox(), last = await page.locator('#filesRoot [data-fx-pane-i="0"] [data-fx-list] [data-fx-row]').last().boundingBox(), y = last.y + last.height + 40; expect(y).toBeLessThan(page.viewportSize().height - 20); return { x: l.x + l.width * 0.6, y }; }],
    ['화면 오른쪽 바깥 여백', async page => { const v = await page.locator('#filesView').boundingBox(); expect(1280 - (v.x + v.width)).toBeGreaterThan(8); return { x: Math.round(v.x + v.width + (1280 - v.x - v.width) / 2), y: v.y + Math.min(v.height - 20, 300) }; }],
  ]) test(`S4 ${name} 1280: ${spot}에서 끌어도 사각형으로 여러 줄 고르기`, async ({ page }) => {
    const s = await opener(1280)(page);
    // 사람처럼 이름 칸 금(손잡이)을 줄여 종류 칸 오른쪽에 빈 자리를 만든다(서버 기억 col_widths와 같은 길).
    const grip = page.locator('#filesRoot [data-fx-pane-i="0"] .fx-head .col-grip').first();
    await grip.focus();
    for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowLeft');
    const p = await from(page, s), first = await s.row('OD!13').boundingBox();
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await page.mouse.move(first.x + first.width * 0.5, first.y + 4, { steps: 12 });
    await expect(page.locator('.marquee-box')).toBeVisible();
    await page.mouse.up();
    await expect(page.locator('.marquee-box')).toHaveCount(0);
    const got = await s.picked();
    expect(got).toEqual(expect.arrayContaining(['od:OD!11', 'od:OD!12', 'od:OD!13']));
    await expect(s.bar).toBeVisible();
    expect(s.moves()).toEqual([]);
    expect(s.errors).toEqual([]);
  });
  test(`D ${name} 1280: 여러 줄 고르고 끌어 폴더 줄에 놓으면 고른 것 전부 옮김`, async ({ page }) => {
    const s = await opener(1280)(page);
    await s.row('OD!11').click({ modifiers: ['Control'] });
    await s.row('OD!13').click({ modifiers: ['Control'] });
    await expect.poll(s.picked).toEqual(['od:OD!11', 'od:OD!13']);
    await expect(s.row('OD!11')).toHaveAttribute('draggable', 'true');
    await dragByName(s.row('OD!11'), s.row('OD!10'));
    await expect.poll(s.moves).toEqual([{ action: 'move', source: 'od', ids: ['OD!11', 'OD!13'], to: 'OD!10', confirm: true }]);
    await expect(s.row('OD!11')).toHaveCount(0);
    await expect(s.row('OD!13')).toHaveCount(0);
    expect(s.errors).toEqual([]);
  });
});
test('D 파일 한 칸 PC 1280: 여러 줄 고르고 끌어 왼쪽 나무 폴더에 놓으면 고른 것 전부 옮김', async ({ page }) => {
  const s = await filesPick(page, 1280, false);
  await s.row('OD!11').click({ modifiers: ['Control'] });
  await s.row('OD!12').click({ modifiers: ['Control'] });
  await dragByName(s.row('OD!12'), page.locator('#filesRoot [data-fx-tree] [data-fx-drop="od:OD!2"]').first());
  await expect.poll(s.moves).toEqual([{ action: 'move', source: 'od', ids: ['OD!11', 'OD!12'], to: 'OD!2', confirm: true }]);
  await expect(s.row('OD!11')).toHaveCount(0);
  await expect(s.row('OD!12')).toHaveCount(0);
  expect(s.errors).toEqual([]);
});

// D7(S70-12 UI-확인창끌기, 2026-11-25 사용자 "휴지통으로 옮길까요 경고창도 좌클릭 드래그해서 이동가능하게"): PC에서 누른 자리 옆에 뜬 작은 확인창(.kptu-ask)은
// 빈 곳(글·여백)을 마우스 왼쪽 단추로 잡고 끌어 옮긴다(공용 app/small-notice.js askPanel → app/anchored-popup.js dragByTitle). 단추 위에서 끌면 그대로, 끈 뒤 Esc = 취소.
// 같은 공용 확인창을 쓰는 화면을 CONFIRM_DRAG_SCREENS에 한 줄 더한다. 자세한 검사(가장자리 가두기·다시 열면 제자리·[휴지통으로])는 confirm-drag.spec.mjs.
async function libraryConfirm(page) {
  const r = await bootLibrary(page, 1280, { folders: [libFolder('fa', 'top-a', { name: '가상 폴더 A' })], items: [] });
  await expandLibraryTree(page);
  await openRowMenuOn(page.locator('#documentList details[data-lu-node="f:fa"] > summary'), '[data-lu-node-menu]'); // S73-137: 마우스 PC는 머리 줄 우클릭
  await page.locator('#luFolderMenu').getByRole('button', { name: '삭제', exact: true }).click();
  return { errors: r.errors, writes: () => r.s.writes.length };
}
async function notesConfirm(page) {
  const { errors } = await notes(page, 1280);
  await openNoteFolderMenu(page, U(100), { root: '#noteRows, [data-nx-tree]' });
  await page.locator('#noteDocMenu [data-nx-delete-folder]').click();
  return { errors, writes: () => 0 };
}
const CONFIRM_DRAG_SCREENS = [['자료실 폴더 삭제', libraryConfirm], ['노트 폴더 삭제', notesConfirm]];
for (const [name, open] of CONFIRM_DRAG_SCREENS) test(`D7 ${name} PC 1280: 확인 창 빈 곳을 끌어 옮기고, 단추 위에서는 안 움직이고, 끈 뒤 Esc = 취소`, async ({ page }) => {
  const s = await open(page);
  const ask = page.locator('.kptu-ask');
  await expect(ask).toBeVisible();
  const start = await askBox(ask);
  await dragAsk(page, ask, { at: await askTextSpot(ask), dx: -150, dy: -100 });
  const moved = await askBox(ask);
  expect(moved).not.toEqual(start);
  expect(Math.abs(moved.x - Math.max(8, start.x - 150))).toBeLessThanOrEqual(2);
  const btn = ask.locator('.kptu-ask-actions button').first(), bb = await btn.boundingBox(), ab = await ask.boundingBox();
  await dragAsk(page, ask, { at: { x: bb.x - ab.x + bb.width / 2, y: bb.y - ab.y + bb.height / 2 }, dx: 120, dy: 80 });
  expect(await askBox(ask)).toEqual(moved);
  await expect(ask).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  expect(s.writes()).toBe(0);
  expect(s.errors).toEqual([]);
});

// ---------- C8 메뉴 닫기(STD-메뉴바깥닫기, S70-78) ----------
// 2026-11-26 사용자 "우클릭해서 이 메뉴온 다음에 빈 공간에 좌클릭하면 메뉴 없어져야해". 우클릭 메뉴·⋯ 메뉴·작은 창은
// ① 바깥 누름(왼쪽·오른쪽) = 닫기만(그 누름은 새 상자·고르기·다른 메뉴를 만들지 않음) ② Esc·뒤로가기 = 닫기 ④ 새 메뉴가 열리면 앞 메뉴 닫힘.
// 공용 지킴이 app/menu-dismiss.js 한 곳. 새 메뉴 화면은 MENU_SCREENS에 한 줄 더한다({panel 메뉴, open 여는 손짓, blank 빈 곳, quiet 다른 동작 없음 확인}).
const C8_BID = 'bs70078';
const C8_SEED = [{ id: 'T1', board_id: C8_BID, body: '가 주제', x: 40, y: 380 }, { id: 'T2', board_id: C8_BID, body: '나 주제', x: 230, y: 380 }];
async function c8Board(page, width) {
  const f = await boardFixture(page, width, { bid: C8_BID, seed: C8_SEED, links: [{ id: 'L1', board_id: C8_BID, from_text: 'T1', to_text: 'T2' }] });
  await expect(nbNode(page, '가 주제')).toHaveCount(1);
  const writes = () => f.textCalls.filter(c => c.method !== 'GET').length + f.linkCalls.filter(c => c.method !== 'GET').length;
  // 다른 동작 없음: 쓰기 요청·새 글 칸·새로 고른 것·다른 메뉴가 생기지 않는다(sel0: 바깥 누름 전 고른 상자 수 — 상자 우클릭은 그 상자를 고른 채 연다).
  const picked = () => page.locator('[data-nb-texts] .nb-sel, [data-nb-cards] .nb-sel').count();
  const quiet = async (sel0 = 0) => {
    expect(writes()).toBe(0);
    await expect(page.locator('[data-nb-text-edit]')).toHaveCount(0);
    await expect(page.locator('[data-nb-selbar]')).toBeHidden();
    expect(await picked()).toBeLessThanOrEqual(sel0);
    await expect(page.locator('#rowMenu:visible, #noteDocMenu:visible, .nb-link-menu:visible')).toHaveCount(0);
  };
  return { ...f, quiet, picked };
}
const lineMid = page => page.locator('[data-nb-hit]').first().evaluate(el => { const p = el.getPointAtLength(el.getTotalLength() / 2), m = el.getScreenCTM(); return { x: p.x * m.a + m.e, y: p.y * m.d + m.f }; });
const MENU_SCREENS = [
  // PC: 보드 빈 곳 우클릭 = 판 메뉴([새 노트 쓰기][PDF로 내보내기][HTML로 내보내기]) — 사용자이 보낸 사진의 메뉴
  ['노트 보드 빈 곳 우클릭 메뉴', [1280], page => page.locator('#noteDocMenu'), async page => { const p = await nbBlank(page); await page.mouse.click(p.x, p.y, { button: 'right' }); await expect(page.locator('#noteDocMenu')).toContainText('새 노트 쓰기'); }],
  // PC: 상자 우클릭 = 공용 줄 메뉴(row-menu.js → anchored-menu.js)
  ['노트 보드 상자 우클릭 메뉴', [1280], page => page.locator('#rowMenu'), async page => { const c = await nbCenter(nbNode(page, '가 주제')); await page.mouse.click(c.x, c.y, { button: 'right' }); }],
  // PC: 노트 화면 빈 곳 메뉴(V91-NM1: 머리 ⋯ 없음 — 보드 위 머리 줄 빈 곳 우클릭). 폰 보드 보기는 판이 화면을 채워 빈 곳이 없다(판 메뉴·보드 칩 ⋯).
  ['노트 보드 빈 곳 메뉴', [1280], page => page.locator('#noteDocMenu'), async page => { await openNoteBlankMenu(page); }],
  // 폰·PC: 선 누르기 = 선 작은 창
  ['노트 보드 선 작은 창', [390, 1280], page => page.locator('.nb-link-menu'), async page => { const m = await lineMid(page); await page.mouse.click(m.x, m.y); }],
];
for (const [name, widths, panelOf, open] of MENU_SCREENS) for (const width of widths) test.describe(`C8 ${name} ${width}`, () => {
  test('빈 곳 왼쪽 누르기 = 닫힘, 새 상자·고르기·다른 메뉴 없음', async ({ page }) => {
    const b = await c8Board(page, width);
    await open(page); await expect(panelOf(page)).toBeVisible();
    let sel0 = await b.picked();
    const p = await nbBlank(page);
    await page.mouse.click(p.x, p.y);
    await expect(panelOf(page)).toBeHidden();
    await b.quiet(sel0);
    // 두 번째 누름부터는 보통 동작(빈 곳 두 번 누르기 = 새 글 상자)
    await page.mouse.dblclick(p.x, p.y);
    await expect(page.locator('[data-nb-text-edit]')).toHaveCount(1);
    expect(b.errors).toEqual([]);
  });
  test('빈 곳 두 번 누르기·상자 위 누르기도 닫기만', async ({ page }) => {
    const b = await c8Board(page, width);
    await open(page); await expect(panelOf(page)).toBeVisible();
    let sel0 = await b.picked();
    const p = await nbBlank(page);
    await page.mouse.dblclick(p.x, p.y); // 첫 누름이 닫고, 그 손짓의 두 번 누르기는 새 상자를 만들지 않는다
    await expect(panelOf(page)).toBeHidden();
    await page.waitForTimeout(500);
    await b.quiet(sel0);
    await open(page); await expect(panelOf(page)).toBeVisible();
    sel0 = await b.picked();
    const c = await nbCenter(nbNode(page, '나 주제'));
    await page.mouse.click(c.x, c.y, width > 600 ? { button: 'right' } : {}); // 오른쪽 누름도 닫기만(새 메뉴·고르기 없음)
    await expect(panelOf(page)).toBeHidden();
    await b.quiet(sel0);
    expect(b.errors).toEqual([]);
  });
  test('Esc·뒤로가기 = 닫힘(화면·주소 그대로)', async ({ page }) => {
    const b = await c8Board(page, width);
    await open(page); await expect(panelOf(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panelOf(page)).toBeHidden();
    await expect(page.locator('[data-note-board]')).toBeVisible();
    const url = page.url();
    await open(page); await expect(panelOf(page)).toBeVisible();
    const sel0 = await b.picked();
    await page.goBack();
    await expect(panelOf(page)).toBeHidden();
    await expect(page.locator('[data-note-board]')).toBeVisible();
    expect(page.url()).toBe(url);
    await b.quiet(sel0);
    expect(b.errors).toEqual([]);
  });
  // ③ 스크롤은 사람이 민 것만 닫는다(STAB-메뉴닫힘, 흔들림 묶음 B): 메뉴가 열린 뒤 화면이 스스로 옮긴 스크롤(늦게 온 자료로 쪽 높이가 바뀜 —
  // 여기서는 쪽 끝에 칸을 붙이고 스크롤 자리를 옮겨 흉내)은 닫지 않는다. 전에는 연 뒤 0.3초가 지나면 그런 스크롤도 '바깥 스크롤'로 닫았다
  // (일기 우클릭 메뉴가 보인 뒤 사라짐 #4866). 그 0.3초를 넘긴 뒤에 옮긴다. 자판 스크롤 키(PageDown)로 민 스크롤은 그대로 닫는다.
  test('화면이 스스로 옮긴 스크롤은 닫지 않고, 자판으로 민 바깥 스크롤은 닫는다', async ({ page }) => {
    const b = await c8Board(page, width);
    await open(page); await expect(panelOf(page)).toBeVisible();
    const at = await page.evaluate(() => performance.now());
    await page.waitForFunction(t => performance.now() - t > 400, at);
    const y = await page.evaluate(() => new Promise(done => {
      const tall = document.createElement('div'); tall.dataset.c8Tall = ''; tall.style.height = '3000px'; document.body.append(tall);
      window.scrollTo({ top: 200, behavior: 'instant' });
      requestAnimationFrame(() => requestAnimationFrame(() => done(window.scrollY))); // scroll 알림은 다음 그리기 차례 안에 온다
    }));
    await expect(panelOf(page)).toBeVisible();
    expect(y).toBe(200);
    await page.keyboard.press('PageDown');
    await expect(panelOf(page)).toBeHidden();
    expect(b.errors).toEqual([]);
  });
});
// ④ 한 번에 하나: 선 작은 창을 연 채 다른 ⋯ 메뉴(보드 칩 ⋯)를 열면 선 창은 닫힌다(PC는 상자 우클릭 메뉴 → ⋯도).
// V91-NM1: 노트 화면 머리 ⋯는 없어져, 두 번째 메뉴 단추는 보드 이름 칩의 ⋯([data-nbb-cur-more])다.
for (const width of [390, 1280]) test(`C8 노트 보드 ${width}: 두 번째 메뉴가 열리면 첫 메뉴는 닫힌다`, async ({ page }) => {
  const b = await c8Board(page, width);
  const m = await lineMid(page); await page.mouse.click(m.x, m.y);
  await expect(page.locator('.nb-link-menu')).toBeVisible();
  await page.locator('[data-nbb-cur-more]').click();
  await expect(page.locator('[data-nbb-menu]')).toBeVisible();
  await expect(page.locator('.nb-link-menu')).toBeHidden();
  if (width > 600) {
    await page.keyboard.press('Escape'); await expect(page.locator('[data-nbb-menu]')).toBeHidden();
    const c = await nbCenter(nbNode(page, '가 주제')); await page.mouse.click(c.x, c.y, { button: 'right' });
    await expect(page.locator('#rowMenu')).toBeVisible();
    await page.locator('[data-nbb-cur-more]').click();
    await expect(page.locator('[data-nbb-menu]')).toBeVisible();
    await expect(page.locator('#rowMenu')).toBeHidden();
  }
  expect(b.errors).toEqual([]);
});
// ---------- W3 오른쪽 밀기 = 여러 개 고르기(S70-64 UI-오른쪽밀기고르기, 기준표 8절 W3) ----------
// 2026-11-26 07:44 사용자 "오른쪽으로 밀면 선택이 되는데 이거는 복수선택 용이야 / 선택시 전체선택이랑 삭제 칸이 나와 복수 또는 일괄 삭제
// / 전테선택은 누르면 체크표시되고 다시 누르면 전체 선택 해제 / 다 이런식으로 왼쪽에서 오른쪽으로 스와이프 하는 건".
// 공용 줄 밀기(row-swipe.js)를 쓰는 목록마다 같은 검사: 오른쪽 밀기 → [선택] 칸이 열림 → 칸을 눌러 그 줄 고름 · 줄 눌러 더 고르기 ·
// [전체 선택] 켜기(체크 표시·전체 개수)·끄기(0개 → 고르기 끝) · 뒤로가기 = 고르기만 끝(화면 그대로) · [삭제] 일괄.
// [삭제]는 그 목록 길(되돌리기가 있으면 확인 없이 바로 + [되돌리기], 없으면 확인 한 번) — 화면마다 del()이 확인한다. 새 밀기 목록은 이 표에 한 줄 더한다.
import { openEmphasisFixture } from './helpers/calendar-task-emphasis.mjs';
async function swipeRight(locator, dx = 60) {
  await expect(async () => {
    await expect(locator).toBeVisible();
    const sent = await locator.evaluate((el, { dx }) => {
      if (!el.isConnected) return false;
      const r = el.getBoundingClientRect(), x = r.left + Math.min(r.width / 3, 120), y = r.top + r.height / 2;
      const fire = (type, cx) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: y }));
      fire('pointerdown', x); for (let i = 1; i <= 8; i++) fire('pointermove', x + dx * i / 8); fire('pointerup', x + dx);
      return true;
    }, { dx });
    expect(sent).toBe(true);
    // READ-밀기선택분리(2026-12-05): 오른쪽 밀기는 [선택] 칸만 연다 → 그 칸을 눌러야 그 줄이 골라진다(밀기 끝에 바로 고르지 않음).
    const cell = locator.page().locator('[data-row-swipe-key="select"]').first();
    await expect(cell).toBeVisible({ timeout: 2000 });
    await expect(locator.page().locator('.row-swipe-pickbar:visible')).toHaveCount(0);
    await cell.click();
  }).toPass({ timeout: 10000 });
}
const swipeTick = async page => { try { await page.clock.setFixedTime(await page.evaluate(() => Date.now() + 1000)); } catch { /* 시계를 멈추지 않은 화면 */ } };
async function tasksSwipe(page) {
  const tasks = ['a', 'b', 'c'].map(id => ({ id, title: '할 일 ' + id, taskListId: '@default', taskListTitle: '내 할 일', due: null, status: 'needsAction', notes: '' }));
  await page.setViewportSize({ width: 390, height: 844 });
  await openEmphasisFixture(page, { view: 'list', now: Date.parse('2026-10-08T03:00:00Z'), events: [], tasks });
  const calls = [];
  await page.route('**/functions/v1/google-tasks**', async route => {
    const url = new URL(route.request().url()), action = url.searchParams.get('action'), body = route.request().postDataJSON?.() || null;
    calls.push({ action, body });
    const ok = json => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(json) });
    if (action === 'links') return ok({ links: [], meeting_links: [] });
    if (action === 'delete') return ok({ ok: true });
    return ok({ connected: true, authorized: true, needs_reconnect: false, tasks, pending_scope: 'all' });
  });
  await page.evaluate(() => window.KPTURouter.go('tasks'));
  await expect(page.locator('[data-gt-count]')).toHaveText('할 일 3개');
  const row = id => page.locator(`#gtTaskBody .gt-row[data-google-task="${id}"]`);
  return {
    scope: page.locator('#tasksView, #gtTaskBody').first(), rows: page.locator('#gtTaskBody .gt-row[data-google-task]'), total: 3,
    first: row('a'), second: row('b'), tapAt: l => l.locator('.gt-title, [data-gt-edit]').first(),
    // 되돌리기가 있는 목록: 확인 창 없이 바로 '삭제 대기' + [되돌리기], [되돌리기] 한 번이면 둘 다 그대로.
    async del() {
      await expect(page.locator('.kptu-ask')).toHaveCount(0);
      await expect(page.locator('[data-gt-undo="a"]')).toBeVisible();
      await expect(page.locator('[data-gt-undo="b"]')).toBeVisible();
      await page.locator('[data-gt-undo="a"]').click(); await page.locator('[data-gt-undo="b"]').click();
      await expect(row('a')).toBeVisible(); await expect(row('b')).toBeVisible();
      expect(calls.filter(c => c.action === 'delete')).toEqual([]);
    },
  };
}
async function readingSwipe(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await openHome(page);
  const SBU = 'https://xmlkxfjeagycwttklxjw.supabase.co';
  const ids = ['a6810000-0000-4000-8000-000000000011', 'a6810000-0000-4000-8000-000000000012', 'a6810000-0000-4000-8000-000000000013'];
  const s = { rows: ids.map((id, i) => ({ id, url: `https://example.com/${i}`, title: `가짜 글 ${i + 1}`, site: 'example.com', saved_at: `2026-11-2${i + 1}T01:00:00Z`, read_at: null, body_state: 'ok', body_at: '2026-11-21T01:00:10Z', business_area_id: null, updated_at: '2026-11-21T01:00:10Z' })), deletes: [] };
  await page.route(SBU + '/**', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.pathname !== '/rest/v1/app_reading_items') return route.fallback();
    const id = (u.searchParams.get('id') || '').replace(/^eq\./, '');
    if (req.method() === 'DELETE') { s.deletes.push(id); toTrash(s, id); return route.fulfill({ status: 204 }); } // 서버 가로채기 흉내: 휴지통으로(TRASH-저장한글)
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(id ? s.rows.filter(x => x.id === id) : s.rows) });
  });
  await readingTrashRoutes(page, s);
  await page.locator('#mobileMenuTab').click();
  await clickSheetSub(page, 'reading'); // NAV-파일·읽기합침: [읽기] 칸 → 저장한 글
  const list = page.locator('#readingView [data-rd-list]');
  await list.locator('.rd-switch [data-filter-value="all"]').click();
  await expect(list.locator('.rd-row[data-rd-open]')).toHaveCount(3);
  const row = id => list.locator(`.rd-row[data-rd-open="${id}"]`);
  return {
    scope: page.locator('#readingView'), rows: list.locator('.rd-row[data-rd-open]'), total: 3,
    first: row(ids[0]), second: row(ids[1]), tapAt: l => l,
    // TRASH-저장한글: 휴지통으로 가고 [되돌리기]가 있는 목록 — 확인 창 없이(K1) 고른 줄만 휴지통으로, 알림 하나.
    async del() {
      await expect(page.locator('.kptu-ask')).toHaveCount(0);
      await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText('2개를 휴지통으로 옮겼어요.');
      await expect.poll(() => [...s.deletes].sort()).toEqual([ids[0], ids[1]].sort());
      await expect(list.locator('.rd-row[data-rd-open]')).toHaveCount(1);
    },
  };
}
const SWIPE_PICK_SCREENS = [['할 일', tasksSwipe], ['저장한 글', readingSwipe]];
for (const [name, open] of SWIPE_PICK_SCREENS) test(`W3 ${name} 폰 390: 오른쪽 밀기 = 고르기, 줄 눌러 더 고르기, [전체 선택] 켜고 끄기(체크), 뒤로가기로 끝, [삭제] 일괄`, async ({ page }) => {
  test.setTimeout(120000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const s = await open(page);
  const bar = s.scope.locator('.row-swipe-pickbar');
  const count = bar.locator('.row-swipe-pick-count'), all = bar.locator('[data-row-pick-all]');
  const here = () => page.evaluate(() => [location.href, window.KPTURouter?.current]);
  const at = await here();
  // ① 오른쪽으로 조금(반 칸 넘게) 밀면 [선택] 칸이 열리고(아직 선택 0개), 칸을 누르면 그 줄이 골라진다 — 칸은 남지 않는다.
  await swipeRight(s.first, 60);
  await expect(bar).toBeVisible();
  await expect(count).toHaveText('1개 선택됨');
  await expect(s.scope.locator('.row-swipe-acts')).toHaveCount(0);
  // 막대: [전체 선택](꺼짐 = 빈 네모) · [삭제] 맨 끝. [✕]·'n개 선택됨' 글자는 없다(S70-64b — 개수는 화면 읽기에만).
  await expect(bar.locator('[data-row-pick-stop], .kptu-sb-close')).toHaveCount(0);
  expect(await visibleText(bar)).not.toMatch(/선택됨|그만/);
  await expect(all).toHaveAttribute('aria-checked', 'false');
  await expect(all).toHaveAttribute('data-sb-icon', 'box');
  await expect(all).toContainText('전체 선택');
  await expect(bar.locator('[data-row-pick-act]').last()).toHaveAttribute('data-row-pick-act', 'delete');
  // 막대가 하단바를 가리지 않는다(P3).
  const [barBottom, tabTop] = await Promise.all([bar.evaluate(b => b.getBoundingClientRect().bottom), page.locator('#mobileMenuTab').evaluate(t => t.getBoundingClientRect().top)]);
  expect(barBottom).toBeLessThanOrEqual(tabTop);
  // ② 고르기 중 줄 누르기 = 고름/풀림.
  await s.tapAt(s.second).click();
  await expect(count).toHaveText('2개 선택됨');
  await s.tapAt(s.second).click();
  await expect(count).toHaveText('1개 선택됨');
  // ③ [전체 선택] = 체크 표시 + 화면 목록 전체, 다시 누르면 모두 풀림 → 0개라 고르기 끝.
  await all.click();
  await expect(all).toHaveAttribute('aria-checked', 'true');
  await expect(all).toHaveAttribute('data-sb-icon', 'all');
  await expect(count).toHaveText(`${s.total}개 선택됨`);
  await all.click();
  await expect(bar).toBeHidden();
  // ④ 뒤로가기 = 고르기만 끝(화면·주소 그대로).
  await swipeTick(page);
  await swipeRight(s.first, 60);
  await expect(count).toHaveText('1개 선택됨');
  await page.goBack();
  await expect(bar).toBeHidden();
  expect(await here()).toEqual(at);
  // 다시 고르면 처음부터.
  await swipeTick(page);
  await swipeRight(s.first, 60);
  await expect(count).toHaveText('1개 선택됨');
  // ⑤ [삭제] = 고른 것 한꺼번에(그 목록 길).
  await s.tapAt(s.second).click();
  await expect(count).toHaveText('2개 선택됨');
  await bar.locator('[data-row-pick-act="delete"]').click();
  await s.del();
  await expect(bar).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(errors).toEqual([]);
});

// S70-64b UI-오른쪽밀기고르기 정정(사용자 11/26 07:46 "그만은 필요없어 폰 뒤로가기 버튼 누르면 되고 Pc는 esc가 그거야 / 전체선택 저장 삭제 만 있음 될 듯? 읽을 거리 선택 메뉴에서는"):
// 고르기 막대 화면 표(폰 390). 막대에는 [✕]·'n개 선택됨'·[그만] 글자가 없고, 칸 이름·개수가 규칙과 같다. 뒤로가기(폰)·Esc(PC 자판)로 고르기만 끝(화면·주소 그대로).
//   줄 고르기 목록(row-swipe.js) = [전체 선택][삭제], 읽을 거리 = [전체 선택][저장][삭제].
//   노트·자료실은 그 화면의 고르기 모드(꾹 누르기·오른쪽 밀기가 같은 막대) — 맨 앞 [전체 선택]·맨 끝 [삭제], 가운데 [폴더로 옮기기] 등은 그 화면 것(PR 본문 '요청과 다른 점').
// 막대가 있는 화면이 늘면 아래 표에 한 줄 더한다(docs/design/standard-interactions.md W3 막대 화면 표).
const barNames = bar => bar.evaluate(el => [...el.querySelectorAll('button.kptu-sb-act:not(.kptu-sb-more)')].filter(b => !b.hidden)
  .map(b => (b.querySelector('.kptu-act-tx')?.textContent || b.getAttribute('aria-label') || '').trim()));
async function newsSwipe(page) {
  const { errors } = await startNews(page, 390);
  await openNews(page, 390);
  const item = id => page.locator(`#newsRoot [data-nc-item="${id}"]`);
  await expect(item('c1')).toBeVisible();
  return { errors, bar: page.locator('#newsRoot .row-swipe-pickbar'), start: () => swipeRight(item('c1'), 60), want: ['전체 선택', '저장', '삭제'] };
}
// want: 막대 칸. 저장한 글은 PCM3(2026-12-09 사용자 결정 대안 ①)으로 [메뉴](고른 줄의 메뉴)가 더해져 세 칸.
const swipeOf = (open, want = ['전체 선택', '삭제']) => async page => { const s = await open(page); const errors = []; page.on('pageerror', e => errors.push(e.message));
  return { errors, bar: s.scope.locator('.row-swipe-pickbar'), start: () => swipeRight(s.first, 60), want }; };
const holdOf = (open, middle) => async page => { const s = await open(page, 390);
  return { errors: s.errors, bar: s.bar, start: async () => { await holdAt(page, s.first); await s.afterHold?.(); }, first: '전체 선택', last: '삭제', middle }; };
const BAR_SCREENS = [
  ['할 일', swipeOf(tasksSwipe)],
  ['저장한 글', swipeOf(readingSwipe, ['전체 선택', '메뉴', '삭제'])],
  ['읽을 거리', newsSwipe],
  ['자료실', holdOf(libraryRows, '폴더로 옮기기')],
];
test.describe('W3 고르기 막대 화면 표 폰 390', () => {
  test.use({ hasTouch: true });
  for (const [name, open] of BAR_SCREENS) test(`W3 ${name} 390: 막대 칸 이름·개수가 규칙과 같고 '선택됨'·'그만' 글자·✕ 없음, 뒤로가기·Esc로 고르기 끝`, async ({ page }) => {
    test.setTimeout(120000);
    const s = await open(page);
    const here = () => page.evaluate(() => [location.href, window.KPTURouter?.current]);
    const at = await here();
    await s.start();
    await expect(s.bar).toBeVisible();
    const names = await barNames(s.bar);
    if (s.want) expect(names, `${name} 막대 칸`).toEqual(s.want);
    else { expect(names[0]).toBe(s.first); expect(names.at(-1)).toBe(s.last); expect(names).toContain(s.middle); }
    expect(names).not.toContain('그만');
    await expect(s.bar.locator('.kptu-sb-close, [data-row-pick-stop]')).toHaveCount(0);
    expect(await visibleText(s.bar), `${name} 보이는 글`).not.toMatch(/선택됨|그만/);
    // 폰 뒤로가기 = 고르기만 끝(화면·주소 그대로).
    await page.goBack();
    await expect(s.bar).toBeHidden();
    expect(await here()).toEqual(at);
    // PC 자판 Esc = 같은 끝내기.
    await swipeTick(page);
    await s.start();
    await expect(s.bar).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(s.bar).toBeHidden();
    expect(await here()).toEqual(at);
    expect(s.errors).toEqual([]);
  });
});
// PC 1280: 노트·자료실 고르기도 [✕] 없이 Esc로 끝(커서가 목록 밖 — 문서 바탕 — 에 있어도), 보이는 글에 '선택됨' 없음.
const PC_BAR_SCREENS = [['자료실', keyLibrary, '#librarySelectBar'], ['노트', keyNotes, '[data-nx-select-bar]']];
for (const [name, open, barSel] of PC_BAR_SCREENS) test(`W3 ${name} PC 1280: 고르기 막대 ✕·'선택됨' 글자 없음, 맨 앞 [전체 선택]·맨 끝 [삭제], Esc로 끝`, async ({ page }) => {
  test.setTimeout(90000);
  const s = await open(page);
  const bar = page.locator(barSel);
  await s.pickTwo();
  await expect(bar).toBeVisible();
  const names = await barNames(bar);
  expect(names[0]).toBe('전체 선택');
  expect(names.at(-1)).toBe('삭제');
  await expect(bar.locator('.kptu-sb-close')).toHaveCount(0);
  expect(await visibleText(bar)).not.toMatch(/선택됨|그만/);
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  expect(await s.picked()).toBe(0);
  expect(s.errors).toEqual([]);
});
// ---------- T10 TREE-탐색기꺾쇠(S70-81b, 사용자 2026-11-26 09:25 최종 결정) ----------
// 넓은 화면 왼쪽 폴더 나무 = 윈도 탐색기: 폴더 아이콘 왼쪽 작은 회색 꺾쇠(접힘 › / 펼침 ⌄, 하위 없으면 없음) 누르기 = 펼치기·접기만(오른쪽 그대로),
// 폴더 이름 한 번 = 오른쪽에 그 폴더 내용(나무 펼침 그대로), 이름 두 번 누르기 = 펼치기/접기 + 내용, 끄는 중 접힌 폴더 위에 ~1초 머무르면 펼침,
// 키보드 → 펼치기 · ← 접기 · ↑↓ 줄 옮기기 · Enter = 오른쪽에 그 폴더. 공용 부품 folder-tree-press.mjs ftExplorePress·ftHoverExpander + folder-tree-ui.mjs 꺾쇠.
// 화면 표 T10_SCREENS: 각 화면은 {A: 처음 들어갈 폴더, B: 하위 폴더가 있는 닫힌 폴더, C: B 안 하위 폴더, L: 하위 없는 폴더}와
// row(key) = 나무 줄, right(key) = '오른쪽에 그 폴더가 보인다' 확인을 돌려준다. 이름·id는 모두 지어낸 것. 서버 쓰기 없음.
const fxNames = page => page.locator('#filesRoot [data-fx-pane-i="0"] [data-fx-list] [data-fx-row]').locator(':is(.fx-name, .ft-name)').allTextContents();
async function t10Files(page, width, two) {
  const { errors, server } = await startFiles(page, width);
  const it = o => ({ parent_id: null, is_folder: false, mime: null, size_bytes: 1000, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null, ...o });
  const dir = (source, item_id, name, parent_id = null) => it({ source, item_id, name, parent_id, is_folder: true, size_bytes: null });
  server.items.push(
    dir('gd', 'gdVoice', '가상 녹음 백업'), dir('gd', 'gdRaw', '가상 원본', 'gdVoice'),
    dir('od', 'OD!D', '가상 문서'), dir('od', 'OD!PS', '가상 스크립트', 'OD!D'), dir('od', 'OD!PSM', '가상 모듈', 'OD!PS'),
    it({ source: 'od', item_id: 'OD!DF', parent_id: 'OD!D', name: '가상 목록.txt', mime: 'text/plain' }),
  );
  await openFiles(page, width);
  const fx = page.locator('#filesRoot');
  if (two) {
    await setFilesView(page, 'two');
    await expect(fx.locator('[data-fx-pane-i="1"]')).toHaveCount(1);
    if (await fx.locator('[data-fx-tree]').isHidden()) await fx.locator('[data-fx-tree-tog]').click();
    await expect(fx.locator('[data-fx-tree]')).toBeVisible();
  }
  const want = { 'gd:gdVoice': ['가상 원본'], 'od:OD!D': ['가상 스크립트', '가상 목록.txt'], 'od:OD!PS': ['가상 모듈'] };
  return {
    errors, A: 'gd:gdVoice', B: 'od:OD!D', C: 'od:OD!PS',
    row: k => fx.locator(`[data-fx-tree] .ft-row[data-fx-fold="${k}"]`),
    right: k => expect.poll(() => fxNames(page)).toEqual(want[k]),
    drag: { from: fx.locator('[data-fx-pane-i="0"] [data-fx-list] [data-fx-row]').first() },
  };
}
async function t10Library(page, width) {
  const folders = [
    libFolder('s05', null, { name: '가상 교육', sort_order: 1 }),
    libFolder('s06', null, { name: '가상 선전', sort_order: 2 }),
    libFolder('s06b', null, { name: '가상 카드', parent_id: 's06', sort_order: 1 }),
  ];
  const docs = [libDoc('dA', null), libDoc('dB', null), libDoc('dC', null)];
  const items = [{ document_id: 'dA', folder_id: 's06' }, { document_id: 'dB', folder_id: 's06b' }, { document_id: 'dC', folder_id: 's05' }];
  const r = await bootLibrary(page, width, { folders, items, docs, init: { viewPrefs: { library_two: false } } });
  await page.locator('#libraryGroupBy').selectOption({ label: '폴더' });
  const doc = id => page.locator(`#documentList [data-lu-document="${id}"]`);
  const show = { s05: 'dC', s06: 'dA', s06b: 'dB' };
  return {
    errors: r.errors, A: 's05', B: 's06', C: 's06b',
    row: k => page.locator(`#libraryFolderNav .ft-row:has(> [data-lu-nav="${k}"])`),
    // 위 폴더(s06)를 볼 때 하위 폴더(s06b) 안 자료는 따지지 않는다(하위 폴더 줄로 보일 수 있음).
    right: async k => { await expect(doc(show[k])).toBeVisible(); for (const [f, d] of Object.entries(show)) if (f !== k && !(k === 's06' && f === 's06b')) await expect(doc(d)).toHaveCount(0); },
    drag: { from: doc('dC') },
  };
}
async function t10Notes(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const row = (id, title, updated_at, folder) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 본문', occurred_at: updated_at, created_at: updated_at, updated_at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: { folder_id: folder } });
  const rows = [row('n1', '가상 상위 노트', '2026-10-16T01:00:00Z', U(1)), row('n2', '가상 하위 노트', '2026-10-12T01:00:00Z', U(2)), row('n3', '가상 다른 노트', '2026-10-10T01:00:00Z', U(3))];
  const folders = [
    { id: U(1), workspace_id: 'w', parent_id: null, name: '가상 회의', sort_order: 1024, created_at: '2026-10-01T00:00:00Z' },
    { id: U(2), workspace_id: 'w', parent_id: U(1), name: '가상 11월', sort_order: 1024, created_at: '2026-10-01T00:00:00Z' },
    { id: U(3), workspace_id: 'w', parent_id: null, name: '가상 기획', sort_order: 2048, created_at: '2026-10-01T00:00:00Z' },
  ];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: rows.map(x => structuredClone(x)) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 3');
  const right = page.locator('#noteRows');
  const show = { [U(1)]: 'n1', [U(2)]: 'n2', [U(3)]: 'n3' };
  return {
    errors, A: U(3), B: U(1), C: U(2),
    row: k => page.locator(`[data-nx-tree] .ft-row[data-nx-folder="${k}"]`),
    right: async k => { await expect(right.locator(`[data-note-row="${show[k]}"]`)).toBeVisible(); for (const [f, n] of Object.entries(show)) if (f !== k && !(k === U(1) && f === U(2))) await expect(right.locator(`[data-note-row="${n}"]`)).toHaveCount(0); },
  };
}
async function t10Photos(page, width) {
  const folders = [{ id: 'S1', name: '가상 여행', parent_id: 'T' }, { id: 'S2', name: '가상 가족', parent_id: 'T' }, { id: 'S21', name: '가상 생일', parent_id: 'S2' }, { id: 'S211', name: '가상 케이크', parent_id: 'S21' }];
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 900 });
  await openHome(page);
  await installViewPrefsServer(page);
  await page.route(u => u.origin === SB && ['/rest/v1/app_diary_stars', '/rest/v1/app_photo_tags', '/rest/v1/app_photo_tag_items'].includes(u.pathname), r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '가상 카메라' }, can_delete: true } });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'months') return r.fulfill({ json: { months: {}, total: 0 } });
    if (body.action === 'library') return r.fulfill({ json: { items: [], next_cursor: null, indexing: false } });
    if (body.action === 'folders-tree') return r.fulfill({ json: { top: { id: 'T', name: '가상 카메라', count: 0, total: 0 }, folders: folders.map(f => ({ ...f, enabled: true, count: 0, total: 0 })), indexing: false } });
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
  await clickView(page, 'photos');
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
  const pane = page.locator('#photosRoot .photos-fx-pane');
  const kid = { S1: '', S2: 'S21', S21: 'S211' };
  return {
    errors, A: 'S1', B: 'S2', C: 'S21',
    row: k => page.locator(`#photosRoot [data-photos-fx-tree] .ft-row[data-photos-folder="${k}"]`),
    right: async k => { for (const [f, c] of Object.entries(kid)) if (c) await expect(pane.locator(`[data-photos-fx-open="${c}"]`)).toHaveCount(f === k ? 1 : 0); },
  };
}
const T10_SCREENS = [
  ['파일 한 칸', (page, w) => t10Files(page, w, false)],
  ['파일 두 칸', (page, w) => t10Files(page, w, true)],
  ['자료실', t10Library],
  ['노트', t10Notes],
  ['사진', t10Photos],
];
const t10Name = row => row.locator(':scope > .ft-main');
const t10Tog = row => row.locator(':scope > button.ft-tog');
const t10Shown = async (s, k) => { await expect(s.row(k)).toHaveClass(/ft-current/); await s.right(k); };
for (const [name, open] of T10_SCREENS) test(`T10 ${name} PC 1280: 꺾쇠 = 펼치기·접기만(오른쪽 그대로), 이름 한 번 = 오른쪽 그 폴더, 두 번 = 펼치기/접기 + 그 폴더, 키보드 → ← ↓ Enter`, async ({ page }) => {
  test.setTimeout(90000);
  const s = await open(page, 1280);
  const A = s.row(s.A), B = s.row(s.B), C = s.row(s.C);
  await expect(B).toBeVisible();
  // ① 꺾쇠 모양: 하위가 있는 B는 폴더 아이콘 왼쪽 작은 꺾쇠 단추, 닫혀 있음(›).
  await expect(t10Tog(B).locator('.kptu-chev')).toHaveCount(1);
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'false');
  const chevX = (await t10Tog(B).boundingBox()).x, icoX = (await t10Name(B).locator('.ft-ico').boundingBox()).x;
  expect(chevX).toBeLessThan(icoX);
  // ② 이름 한 번 = 오른쪽에 A(나무 펼침은 바뀌지 않음).
  await t10Name(A).click();
  await t10Shown(s, s.A);
  // ③ B 꺾쇠 = 펼치기만: C가 보이고, 오른쪽은 A 그대로, B는 지금 폴더가 아님.
  await t10Tog(B).click();
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'true');
  await expect(C).toBeVisible();
  await expect(B).not.toHaveClass(/ft-current/);
  await t10Shown(s, s.A);
  // 다시 꺾쇠 = 접기만(오른쪽 그대로).
  await t10Tog(B).click();
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'false');
  await expect(C).toHaveCount(0);
  await t10Shown(s, s.A);
  // ④ B 이름 한 번 = 오른쪽에 B, 나무는 접힌 그대로(펼치지 않음). 다시 한 번 눌러도 접힘·펼침 그대로.
  await t10Name(B).click();
  await t10Shown(s, s.B);
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(700); // 두 번 누르기(더블클릭)로 세지 않게 사람처럼 띄어 누른다(브라우저 더블클릭 간격 ~500ms)
  await t10Name(B).click();
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'false');
  await t10Shown(s, s.B);
  // ⑤ 키보드: B 이름에서 → = 펼치기, ← = 접기(오른쪽 그대로), → 뒤 ↓ = C, Enter = 오른쪽에 C.
  await t10Name(B).focus();
  await page.keyboard.press('ArrowRight');
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'false');
  await t10Shown(s, s.B);
  await page.keyboard.press('ArrowRight');
  await expect(C).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(t10Name(C)).toBeFocused();
  await page.keyboard.press('Enter');
  await t10Shown(s, s.C);
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'true');
  // ⑥ 두 번 누르기: A를 보는 중 닫힌 B 이름 두 번 = 오른쪽에 B + 펼침. 다시 두 번 = 접힘(오른쪽 B 그대로).
  await t10Tog(B).click();
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'false');
  await t10Name(A).click();
  await t10Shown(s, s.A);
  await t10Name(B).dblclick();
  await t10Shown(s, s.B);
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'true');
  await expect(C).toBeVisible();
  await t10Name(B).dblclick();
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'false');
  await t10Shown(s, s.B);
  expect(s.errors).toEqual([]);
});

// T10 ⑤ 끄는 중 접힌 나무 폴더 위에 ~1초 머무르면 저절로 펼친다(오른쪽 그대로, 놓지 않으면 아무것도 안 옮김). 끄는 것이 있는 화면만(파일·자료실).
for (const [name, open] of T10_SCREENS.slice(0, 3)) test(`T10 ${name} PC 1280: 끄는 중 접힌 나무 폴더 위에 머무르면 펼침`, async ({ page }) => {
  test.setTimeout(90000);
  const s = await open(page, 1280);
  await t10Name(s.row(s.A)).click();
  await t10Shown(s, s.A);
  const B = s.row(s.B);
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'false');
  await expect(s.drag.from).toBeVisible();
  await s.drag.from.hover({ position: await nameSpot(s.drag.from) }); // S71-45: 이름 글자를 잡고(S12)
  await page.mouse.down();
  const b = await t10Name(B).boundingBox();
  await page.mouse.move(b.x + 40, b.y + b.height / 2, { steps: 8 });
  await page.mouse.move(b.x + 44, b.y + b.height / 2, { steps: 2 });
  await expect(s.row(s.C)).toBeVisible({ timeout: 4000 });
  await expect(t10Tog(B)).toHaveAttribute('aria-expanded', 'true');
  await expect(s.drag.from).toBeVisible(); // 오른쪽(끌던 줄)은 그대로
  await page.mouse.move(5, 5, { steps: 4 });
  await page.mouse.up();
  await t10Shown(s, s.A);
  expect(s.errors).toEqual([]);
});

// ---------- Q3 검색칸은 누른 자리 그대로(S71-07 SEARCH-누른자리그대로) ----------
// 2026-11-26 13:51 사용자 "노트에서처럼 검색창 클릭하고 검색 화면에서 검색창 위치가 같아야 함": 홈 '전체 검색'과 메뉴마다 '<메뉴>에서 찾기' 칸은
// 누르기 전(폰 600px 미만 메뉴 화면은 돋보기로 편 뒤) · 누른 뒤 · 친 뒤 같은 자리·같은 크기다. 결과·안내만 아래에 뜬다. 폰 390 · 폴드 펼침(폰 틀) 690 · PC 1280.
// 메뉴 화면 표는 S70-57 표 하나(helpers/menu-find/index.mjs)를 같이 쓴다.
import MENU_FINDS from './helpers/menu-find/index.mjs';
const Q3_WIDTHS = [390, 690, 1280];
const q3Box = async loc => { const b = await loc.boundingBox(); expect(b).not.toBeNull(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
// 누르기 전 자리: 맨 위 줄이 다 그려질 때까지(PC 위치 줄·단추 상자가 늦게 붙으면 칸 폭이 바뀐다 — 누르기와 상관없음) 두 번 잰 값이 같아질 때를 쓴다.
const q3Settled = async loc => { let last = null; for (let i = 0; i < 20; i++) { const b = await q3Box(loc); if (last && ['x', 'y', 'w', 'h'].every(k => last[k] === b[k])) return b; last = b; await loc.page().waitForTimeout(150); } return last; };
const q3Same = (a, b, what) => { for (const k of ['x', 'y', 'w', 'h']) expect(Math.abs(a[k] - b[k]), `${what} ${k}`).toBeLessThanOrEqual(1); };
// S71-41 HOME-머리한줄(사용자 요청 11/26): 폰 틀 홈은 날짜 줄 끝 돋보기 → 누르면 그 첫 줄 자리에
// 전체 검색 칸(전체 검색 화면 머리 줄)이 열리고 결과만 아래. 칸은 돋보기와 같은 줄(가운데 높이 같음)·오른쪽 끝 같음, 친 뒤에도 그대로. PC 틀은 맨 위 줄 칸 그대로.
for (const width of Q3_WIDTHS) test(`Q3 홈 ${width}: '전체 검색'을 누르면 그 자리(폰 틀은 돋보기 줄)에서 입력, 결과만 아래 · 뒤로 = 홈 원래 상태`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const phone = width <= 760;
  const input = page.locator(phone ? '#gsHeadInput' : '#gsTopInput');
  const entry = phone ? page.locator('#homeView [data-journal-find]') : input;
  await expect(entry).toBeVisible();
  if (phone) { await expect(entry).toHaveAccessibleName('전체 검색'); await expect(input).toBeHidden(); }
  else await expect(input).toHaveAttribute('placeholder', '전체 검색');
  const before = await q3Settled(entry);
  await entry.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute('placeholder', '전체 검색');
  let opened = before;
  if (phone) {
    await expect(page.locator('#searchView')).toBeVisible();
    await expect(page.locator('#homeView')).toBeHidden();
    // 화면 안 두 번째 칸·'검색' 제목 줄 없음.
    await expect(page.locator('#searchView input')).toHaveCount(0);
    await expect(page.locator('#appView > .mobile-shell-header [data-mobile-view-name]')).toBeHidden();
    opened = await q3Box(input);
    // 돋보기가 있던 그 줄: 가운데 높이 같고 오른쪽 끝 같음(칸은 그 줄 왼쪽으로 펼쳐짐).
    expect(Math.abs((opened.y + opened.h / 2) - (before.y + before.h / 2)), '같은 줄').toBeLessThanOrEqual(2);
    expect(Math.abs((opened.x + opened.w) - (before.x + before.w)), '오른쪽 끝').toBeLessThanOrEqual(1);
    expect(opened.h).toBe(36);
  } else q3Same(before, await q3Box(input), '누른 뒤');
  await input.pressSequentially('가상', { delay: 20 });
  await expect(input).toHaveValue('가상');
  if (!phone) await expect(page.locator('#gsPanel')).toBeVisible();
  q3Same(opened, await q3Box(input), '친 뒤');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  // 뒤로: 폰 틀은 기기 뒤로가기(전체 검색 화면을 닫음), PC 틀은 Esc(결과 창을 닫음). 홈은 원래 상태.
  if (phone) {
    await page.goBack();
    await expect(page.locator('#homeView')).toBeVisible();
    await expect(input).toHaveValue('');
    await expect(input).toBeHidden();
  } else {
    await page.keyboard.press('Escape');
    await expect(page.locator('#gsPanel')).toBeHidden();
    await expect(page.locator('#homeView')).toBeVisible();
  }
  q3Same(before, await q3Box(entry), '뒤로 뒤');
  expect(errors).toEqual([]);
});
for (const width of Q3_WIDTHS) for (const c of MENU_FINDS) test(`Q3 ${c.name} ${width}: '${c.label}' 칸은 누르고 쳐도 같은 자리·같은 크기`, async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await c.open(page, width);
  // 화면 그리기가 끝난 뒤(목록·맨 위 줄 단추 상자가 다 그려진 뒤) 잰다.
  await expect.poll(async () => { if (c.settle) await c.settle(page); return c.rows(page).count(); }).toBe(c.before);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const find = screenFindLocator(page);
  await expect(find).toHaveAttribute('data-screen-find', /.+/);
  // 폰(600px 미만)은 노트처럼 머리 줄 돋보기를 누르면 그 줄에 칸이 펼쳐진다 — 펼친 칸이 기준.
  if (width < 600) { await page.locator('.mobile-shell-header .sf-open').click(); await expect(find).toBeFocused(); }
  await expect(find).toBeVisible();
  await expect(find).toHaveAttribute('placeholder', c.label);
  const before = await q3Settled(find);
  await find.click();
  await expect(find).toBeFocused();
  q3Same(before, await q3Box(find), '누른 뒤');
  await find.fill(c.query);
  await expect.poll(async () => { if (c.settle) await c.settle(page); return c.rows(page).count(); }).toBe(c.after);
  q3Same(before, await q3Box(find), '친 뒤');
  expect(errors).toEqual([]);
});

// ---------- D3 끌기 중 끝에 가면 저절로 스크롤(S70-75 STD-끌기자동스크롤) ----------
// 사용자 11/26 08:55 "어디서든 파일이든 노트든 뭐든 드래그하면서 스크롤 되어야한다고 모든화면에서": 긴 목록에서 끌어 칸 끝에 대고 있으면 그 칸이 저절로 굴러,
// 처음엔 화면 밖이던 자리에 놓을 수 있다(PC 1280 마우스 + 폰 390 손가락). 끄는 방법(helpers/drag-edge.mjs)은 화면마다 같다.
// 새 끌기 화면이 생기면 DRAG_SCROLL_SCREENS에 한 줄 더한다: open(page, width) → {mode, from, to, box(굴러갈 칸, 없으면 화면), dir, dy, done(놓은 결과), errors}.
const fileItem = o => ({ parent_id: null, is_folder: false, mime: null, size_bytes: 1000, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null, source: 'od', ...o });
async function filesDragScroll(page, width) {
  const { errors, server } = await startFiles(page, width);
  for (let i = 0; i < 40; i++) server.items.push(fileItem({ item_id: 'OD!F' + i, name: '가상 폴더 ' + String(i).padStart(2, '0'), is_folder: true, size_bytes: null }));
  const wide = width >= 761;
  await openFiles(page, width, { two: wide });
  let root = '#filesRoot';
  if (wide) {
    await setFilesView(page, 'two');
    root = '#filesRoot [data-fx-pane-i="0"]';
  } else await phoneFolder(page, 'od');
  // 이름순이라 '가상 폴더 00'이 맨 위, '가짜 사진함'(OD!2)이 맨 아래.
  const row = id => page.locator(`${root} [data-fx-row="od:${id}"]`).first();
  await expect(row('OD!F0')).toBeVisible();
  const box = wide ? row('OD!F0').locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," fx-listcol ")][1]') : null;
  const moved = () => server.calls.filter(c => c.what === 'edge' && c.action === 'move').map(c => JSON.stringify(c.body));
  return { errors, mode: wide ? 'html' : 'touch', from: row('OD!F0'), to: row('OD!2'), box, dir: 'down',
    done: async () => {
      // 손가락으로 놓으면 [복사][옮기기]를 고른다(PC 같은 칸 놓기는 바로 옮김).
      if (!wide) await page.locator('#filesRoot [data-fx-dropask] [data-fx-drop-go="move"]').click();
      await expect.poll(() => moved().some(b => b.includes('OD!F0') && b.includes('OD!2'))).toBe(true);
    } };
}
async function notesDragScroll(page, width) {
  await page.setViewportSize({ width, height: 800 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const row = (id, title) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title, occurred_at: '2026-10-10T01:00:00Z', created_at: '2026-10-10T01:00:00Z', updated_at: '2026-10-10T01:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: {} });
  const rows = Array.from({ length: 40 }, (_, i) => row('n' + String(i).padStart(2, '0'), '가상 노트 ' + String(i).padStart(2, '0')));
  const folders = Array.from({ length: 40 }, (_, i) => ({ id: U(100 + i), workspace_id: 'w', parent_id: null, name: '가상 폴더 ' + String(i).padStart(2, '0'), sort_order: 1024 * (i + 1), created_at: '2026-10-01T00:00:00Z' }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    if (q.has('metadata->>family_list') || q.has('metadata->>work_list')) return r.fulfill({ json: [] }); // 가족·업무 기억할 것 칸 읽기(목록 아님)
    const pick = x => !q.get('id') || 'eq.' + x.id === q.get('id');
    if (req.method() === 'GET') return r.fulfill({ json: structuredClone(rows.filter(pick)).slice(Number(q.get('offset') || 0)) });
    if (req.method() === 'PATCH') { const hit = rows.filter(x => 'eq.' + x.id === q.get('id')); hit.forEach(x => Object.assign(x, structuredClone(req.postDataJSON()))); return r.fulfill({ json: structuredClone(hit) }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  const folderOf = id => rows.find(r => r.id === id)?.metadata?.folder_id || null;
  if (width >= 761) {
    // PC: 오른쪽 목록의 노트 → 왼쪽 폴더 나무(따로 굴러가는 칸) 맨 아래 폴더.
    const tree = page.locator('[data-nx-tree]');
    await expect(tree.locator(`[data-nx-folder="${U(139)}"]`)).toHaveCount(1);
    return { errors, mode: 'mouse', from: page.locator('#noteRows [data-nx-note="n00"] .basket-title-text').first() /* S12: 이름 글자를 잡아야 줄 끌기(줄 나머지는 사각형) */, to: tree.locator(`[data-nx-folder="${U(139)}"]`).first(), box: tree, dir: 'down',
      done: () => expect.poll(() => folderOf('n00')).toBe(U(139)) };
  }
  // 폰: 첫 화면 나무 맨 아래 '폴더 없음'을 그 자리에서 펼쳐, 맨 아래 노트를 길게 눌러 화면 맨 위 폴더로.
  await page.locator('#noteRows [data-nx-outside] .ft-main').first().click();
  const last = page.locator('#noteRows [data-nx-note="n39"]').first();
  await expect(last).toHaveCount(1);
  return { errors, mode: 'touch', from: last, to: page.locator(`#noteRows [data-nx-folder="${U(100)}"]`).first(), box: null, dir: 'up',
    done: () => expect.poll(() => folderOf('n39')).toBe(U(100)) };
}
// 줄 순서 바꾸기(조직 묶음 손잡이 ⋮⋮): 맨 아래 묶음을 맨 위 묶음 앞으로. 시험 화면에는 앱 머리줄이 없다.
async function orderDragScroll(page, width) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: 560 });
  await page.goto(`${appOrigin}/tests/app-e2e/suborganization-filters-canonical-fixture.html?orgs=order`);
  const card = name => page.locator(`#soOrganizationList .so-org-group[data-so-group="${name}"]`);
  await expect(card('민간도시철도')).toHaveCount(1);
  return { errors, mode: width >= 761 ? 'mouse' : 'touch', hold: 0, from: card('민간도시철도').locator('[data-so-grip="group"]'), to: card('철도').locator('.so-group-heading'), box: null, dir: 'up', dy: -6,
    done: () => expect.poll(() => page.evaluate(() => window.__orgOrderPrefs.org_order?.groups?.map(g => g.name) || null)).toEqual(['민간도시철도', '철도', '지하철', '민자철도']) };
}
const DRAG_SCROLL_SCREENS = [['파일(PC 두 칸)', 1280, filesDragScroll], ['파일', 390, filesDragScroll], ['노트 → 폴더', 1280, notesDragScroll], ['노트 → 폴더', 390, notesDragScroll],
  ['줄 순서(조직 묶음)', 1280, orderDragScroll], ['줄 순서(조직 묶음)', 390, orderDragScroll]];
for (const [name, width, open] of DRAG_SCROLL_SCREENS) test.describe(`D3 ${name} ${width}`, () => {
  if (width < 761) test.use({ hasTouch: true });
  test(`D3 ${name} ${width}: 끌어 칸 끝에 대고 있으면 저절로 굴러 화면 밖 자리에 놓는다`, async ({ page }) => {
    test.setTimeout(60000);
    const s = await open(page, width);
    await dragPastEdge(page, s);
    await s.done();
    expect(s.errors).toEqual([]);
  });
});

// ---------- B1 뒤로가기 = 직전 화면(S71-76 NAV-뒤로가기직전화면) ----------
// 2026-11-26 23:42 사용자 보고(노트 › 저장한 글에서 연 글에서 폰 뒤로가기가 읽을 거리로 감 — 직전 화면 규칙 위반):
// 한 화면 줄이 다른 화면 항목을 열면, 뒤로가기 한 번 = 그 줄이 있던 화면·같은 목록·같은 자리(스크롤). 도착 화면 목록에 멈추지 않는다.
// 폰 390·PC 1280 모두 history.back(폰 앱·삼성 인터넷 뒤로 키와 같은 길). 길 표는 helpers/back-prev/index.mjs 하나.
import { BACK_PATHS, backPress } from './helpers/back-prev/index.mjs';
test.describe('B1 뒤로가기 = 직전 화면', () => {
test.use({ hasTouch: true });
for (const path of BACK_PATHS) for (const width of path.widths) test(`B1 ${path.name} ${width}: 뒤로가기 한 번 = 직전 화면 그 목록 그 자리`, async ({ page }) => {
  const s = await path.boot(page, width);
  const row = path.row(page);
  await row.scrollIntoViewIfNeeded();
  await expect(row).toBeInViewport();
  const at = await page.evaluate(() => navigation.currentEntry.index), url = page.url();
  // 돌아온 화면이 서버 목록을 다시 읽어 줄을 새로 그리는 순간에는 줄의 자리가 없다(null) — 오류로 끝내지 않고 줄이 놓일 때까지 기다려 같은 자리인지 본다.
  const y = async () => { const box = await row.boundingBox(); return box && Math.round(box.y); };
  const before = await y(); expect(before).not.toBeNull();
  await backPress(row, width);
  await path.arrived(page);
  await page.evaluate(() => history.back());
  await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe(path.view);
  await expect(path.list(page)).toBeAttached();
  await expect(row).toBeVisible();
  expect(await page.evaluate(() => navigation.currentEntry.index)).toBe(at);
  expect(page.url()).toBe(url);
  await expect.poll(y).toBe(before);
  expect(s.writes).toEqual([]);
  expect(s.errors).toEqual([]);
});
});

// S13(TRASH-줄그림단추, 2026-11-28 사용자 시안 '마'): 휴지통 줄은 [제목][지운 날][↶ 되살리기][휴지통X 영구 삭제] 그림 단추 줄이고, 꾹 눌러(PC Ctrl+클릭) 고르면
// 줄 앞 동그라미·위 [전체 선택]·아래 막대 'N개 선택 · 되살리기 · 영구 삭제'(서버 쓰기 없음), 다시 누르면 풀림, 뒤로가기·Esc·[취소]로 끝.
// 새 휴지통 화면이 생기면 TRASH_PICK_SCREENS에 한 줄 더한다(공용 부품 app/trash-row.js 한 곳).
const NOTE_TRASH_IDS = ['t1', 't2', 't3'];
async function noteTrashScreen(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const trash = await noteTrash(page, SB);
  NOTE_TRASH_IDS.forEach(t => trash.take({ id: t, workspace_id: 'w', kind: 'note', title: `가상 지운 노트 ${t}`, raw_text: '본문' }, 0));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} }));
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  const item = page.locator(width < 761 ? '#noteRows [data-nx-trash-item]' : '[data-nx-tree] [data-nx-trash-item]');
  await (width < 761 ? item.tap() : item.click());
  const box = page.locator('[data-nx-trash]');
  await expect(box.locator('[data-tr-row]')).toHaveCount(3);
  return { errors, box, rows: box.locator('[data-tr-row]'), writes: () => trash.restored.length + trash.purged.length, canPurge: true };
}
async function filesTrashScreen(page, width) {
  const { errors, server } = await startFiles(page, width);
  server.gdTrash = [1, 2, 3].map(n => ({ id: `gdT${n}`, name: `가짜 지운 파일 ${n}`, is_folder: false, size_bytes: 100 * n, trashed_at: '2026-11-20T01:00:00Z', parent_id: null }));
  await openFiles(page, width);
  await page.locator('#filesRoot [data-fx-box="gd"] [data-fx-cloud-trash="gd"]').click();
  const box = page.locator('dialog[data-fx-trash-sheet][open]');
  await expect(box.locator('[data-tr-row]')).toHaveCount(2); // 서버 흉내는 2개씩 준다
  await box.locator('[data-fx-trash-more]').click();
  await expect(box.locator('[data-tr-row]')).toHaveCount(3);
  return { errors, box, rows: box.locator('[data-tr-row]'), writes: () => server.calls.filter(c => c.what === 'edge' && (c.action === 'untrash' || c.action === 'purge')).length, canPurge: true };
}
// TRASH-조직기록 ②: 조직 관리 ⋯ 아래쪽('쓰는 법' 바로 위) '휴지통 N' → 조직 기록 휴지통 창(공용 trash-box.js → trash-row.js). 서버 흉내는 목록 3줄·되살리기·영구 삭제 개수만 센다.
async function orgRecordTrashScreen(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], writes = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page, { beforeLoad: () => page.route(`${SB}/rest/v1/rpc/app_trash_*`, route => {
    const fn = new URL(route.request().url()).pathname.split('/').pop(), body = route.request().postDataJSON() || {};
    if (fn !== 'app_trash_list') { writes.push(fn); return route.fulfill({ status: 400, json: { message: 'TRASH_NOT_FOUND' } }); }
    return route.fulfill({ json: body.p_kind === 'org_record' ? ['t1', 't2', 't3'].map((id, i) => ({ kind: 'org_record', id, table: 'update', organization_id: 'o', organization_name: '가상 조직', title: '', preview: `가상 지운 기록 ${i + 1}`, deleted_at: '2026-12-08T01:00:00Z', parent_in_trash: false })) : [] });
  }) });
  await clickView(page, 'team');
  const more = page.locator('#soTeamMore');
  await (width < 761 ? more.tap() : more.click());
  const item = page.locator('#soTeamMenu [data-so-trash]');
  await expect(item).toHaveText('휴지통 3');
  await (width < 761 ? item.tap() : item.click());
  const box = page.locator('dialog[data-org-trash-sheet][open]');
  await expect(box.locator('[data-tr-row]')).toHaveCount(3);
  return { errors, box, rows: box.locator('[data-tr-row]'), writes: () => writes.length, canPurge: true };
}
const TRASH_PICK_SCREENS = [
  ['노트 휴지통', noteTrashScreen, [412, 1280]],
  ['[파일] 구글 드라이브 휴지통', filesTrashScreen, [412, 1280]],
  ['조직 기록 휴지통', orgRecordTrashScreen, [412, 1280]],
];
test.describe('S13 휴지통 줄 그림 단추·꾹 눌러 고르기', () => {
  test.use({ hasTouch: true });
  for (const [name, open, widths] of TRASH_PICK_SCREENS) for (const width of widths) test(`S13 ${name} ${width}: 그림 단추 줄 → 꾹 눌러(Ctrl+클릭) 고르기 줄·막대 → 토글·전체 선택 → 뒤로가기·Esc로 끝, 서버 쓰기 없음`, async ({ page }) => {
    const s = await open(page, width), phone = width < 761;
    const first = s.rows.first();
    await expect(first.locator('[data-tr-restore]')).toHaveAttribute('aria-label', /되살리기/);
    expect(await s.rows.first().locator('[data-tr-restore]').evaluate(e => getComputedStyle(e).borderTopWidth)).toBe('0px');
    await expect(first.locator('summary')).toHaveCount(0);
    if (s.canPurge) await expect(first.locator('[data-tr-purge]')).toHaveAttribute('aria-label', /영구 삭제/);
    else await expect(first.locator('[data-tr-purge]')).toHaveCount(0);
    const pickFirst = async () => (phone ? holdAt(page, first.locator('.tr-name')) : first.locator('.tr-name').click({ modifiers: ['Control'] }));
    const tap = l => (phone ? l.tap() : l.click());
    await pickFirst();
    await expect(s.box.locator('[data-tr-row].tr-pick')).toHaveCount(3);
    await expect(s.box.locator('[data-tr-restore],[data-tr-purge]')).toHaveCount(0);
    await expect(s.box.locator('[data-tr-bar] .kptu-sb-count')).toHaveText('1개 선택');
    await expect(s.box.locator('[data-tr-bar]').getByRole('button')).toHaveText(s.canPurge ? ['되살리기', '영구 삭제'] : ['되살리기']);
    await tap(s.rows.nth(1).locator('.tr-name'));
    await expect(s.box.locator('[data-tr-bar] .kptu-sb-count')).toHaveText('2개 선택');
    await tap(s.rows.nth(1).locator('.tr-name'));
    await expect(s.box.locator('[data-tr-bar] .kptu-sb-count')).toHaveText('1개 선택');
    await tap(s.box.locator('[data-tr-all]'));
    await expect(s.box.locator('[data-tr-all]')).toHaveAttribute('aria-checked', 'true');
    await expect(s.box.locator('[data-tr-bar] .kptu-sb-count')).toHaveText('3개 선택');
    await tap(s.box.locator('[data-tr-all]'));
    await expect(s.box.locator('[data-tr-bar]')).toHaveCount(0);
    // 뒤로가기(폰)·Esc(PC) = 고르기만 끝(창·화면은 그대로).
    await pickFirst();
    await expect(s.box.locator('[data-tr-bar]')).toBeVisible();
    if (phone) await page.goBack(); else await page.keyboard.press('Escape');
    await expect(s.box.locator('[data-tr-bar]')).toHaveCount(0);
    await expect(s.rows).toHaveCount(3);
    await expect(s.box).toBeVisible();
    expect(s.writes()).toBe(0);
    expect(s.errors).toEqual([]);
  });
});

// ---------- P1 한 화면(메뉴) 안의 보기 전환은 좌우로 밀어 옮긴다 ----------
// NAV-조직사업합침(2026-11-28): [조직·사업] 큰 탭 [조직 관리][사업 관리][주간 보고]. 새 보기 전환 화면은 이 표에 한 줄 더한다.
// 화면을 열 때 큰 탭 줄이 칸과 함께 최종 모양(탭 셋)으로 나오고 그 뒤 바뀌지 않는지도 같이 본다(깜박임 없음).
async function orgBizTabs(page) {
  await openHome(page, { menuLayout: null, query: '?view=team' });
  const strip = view => page.locator(`${{ team: '#teamView', meetings: '#meetingsView', weekly: '#homeView' }[view]} [data-orgbiz-tabs]`);
  return {
    views: ['team', 'meetings', 'weekly'],
    strip,
    async swipe(view, dx) {
      const panel = { team: '#teamView', meetings: '#meetingsView', weekly: '#homeView' }[view];
      await page.evaluate(({ panel, dx }) => {
        const box = document.querySelector(`${panel} [data-orgbiz-tabs]`).getBoundingClientRect();
        const x = Math.round(innerWidth / 2), y = Math.round(box.top - 24), target = document.querySelector(panel); // V90-TB1: 큰 탭 줄은 하단바 위 — 줄 위 칸 안 빈 곳에서 시작
        const t = cx => new Touch({ identifier: 3, target, clientX: cx, clientY: y });
        target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t(x)], changedTouches: [t(x)] }));
        target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], changedTouches: [t(x + dx)] }));
      }, { panel, dx });
    },
  };
}
const VIEW_SWIPE_SCREENS = [['조직·사업 큰 탭', orgBizTabs]];
for (const [name, open] of VIEW_SWIPE_SCREENS) test(`P1 ${name} 폰 412: 왼쪽으로 밀면 다음 보기, 오른쪽이면 앞 보기, 끝에서는 그대로, 뒤로가기 = 앞 보기`, async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 412, height: 860 });
  const s = await open(page);
  const current = () => page.evaluate(() => window.KPTURouter?.current);
  for (const [i, view] of s.views.entries()) {
    await expect.poll(current).toBe(view);
    await expect(s.strip(view).locator('button').nth(i)).toHaveAttribute('aria-pressed', 'true');
    await expect(s.strip(view).locator('button')).toHaveCount(s.views.length);
    if (i < s.views.length - 1) await s.swipe(view, -140);
  }
  await s.swipe(s.views.at(-1), -140);
  await page.waitForTimeout(300);
  expect(await current()).toBe(s.views.at(-1));
  await s.swipe(s.views.at(-1), 140);
  await expect.poll(current).toBe(s.views.at(-2));
  await page.goBack();
  await expect.poll(current).toBe(s.views.at(-1));
  expect(errors).toEqual([]);
});

// ---------- S71-45 STD-끌기시작·빈곳놓기·Esc풀기(2026-11-26 사용자 결정 — 윈도 탐색기와 같게) ----------
// S12: 목록 줄의 아이콘 + 이름 글자 위에서 끌면 옮기기, 같은 줄의 나머지(이름 오른쪽 빈 곳·날짜·크기·종류 칸·아이콘 왼쪽 띠)에서 끌면 사각형 고르기.
// S13: Esc = 고른 것 모두 풀기(사각형으로 고른 뒤·줄을 눌러 고른 뒤, 커서가 목록 밖이어도) — 열린 메뉴가 있으면 메뉴만 먼저.
// D10: 어느 폴더 줄에도 걸리지 않는 나무 위·아래 빈 곳에 놓으면 맨 위(뿌리)로 — 이미 맨 위면 아무 일 없음. 폴더 줄 위(이름 오른쪽 같은 줄 포함)는 그 폴더.
// D11: 순서 바꾸기 선은 줄 사이에서만 — 나무 맨 끝 줄의 아래 끝은 빈 곳(D10).
// 화면 표: 파일 한 칸·두 칸(FILE_PICK_SCREENS) · 자료실(PC 1280 왼쪽 나무 + 목록) · 노트 폴더 나무. 이름은 지어낸 것, 가짜 서버.
import { namePoint, nameSpot } from './helpers/grab-name.mjs';
import { readingTrashRoutes, toTrash } from './helpers/reading-trash-server.mjs';
async function marqueeFrom(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await expect(page.locator('.marquee-box')).toBeVisible();
  await page.mouse.move(to.x + 1, to.y + 1, { steps: 2 }); // 고르기 막대가 떠 목록이 내려간 뒤의 자리로 한 번 더(사람 손처럼)
  await page.mouse.up();
  await expect(page.locator('.marquee-box')).toHaveCount(0);
}
const blurAll = page => page.evaluate(() => document.activeElement?.blur?.());
for (const [name, opener] of FILE_PICK_SCREENS) test.describe(`${name} PC 1280 끌기 시작 자리·Esc`, () => {
  for (const [spot, at] of [
    ['바뀐 날 칸', async r => { const b = await r.locator('.fx-day').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }],
    ['크기 칸', async r => { const b = await r.locator('.fx-size').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; }],
    ['아이콘 왼쪽 띠', async r => { const b = await r.boundingBox(), i = await r.locator('.fx-ico').boundingBox(); expect(i.x - b.x).toBeGreaterThan(4); return { x: (b.x + i.x) / 2, y: b.y + b.height / 2 }; }],
    ['이름 오른쪽 빈 곳', async r => { const p = await namePoint(r), d = await r.locator('.fx-day').boundingBox(); const end = await r.locator('.fx-name').evaluate(n => { const g = document.createRange(); g.selectNodeContents(n); return g.getBoundingClientRect().right; }); expect(d.x - end).toBeGreaterThan(30); return { x: (end + d.x) / 2, y: p.y }; }],
  ]) test(`S12 ${name} 1280: ${spot}에서 끌면 사각형으로 여러 줄 고르기(옮기지 않음)`, async ({ page }) => {
    const s = await opener(1280)(page);
    const p = await at(s.row('OD!12')), top = await s.row('OD!13').boundingBox(); // 이름 차례: 2026 폴더 · 메모(13) · 안내문(11) · 예산표(12)
    await marqueeFrom(page, p, { x: p.x - 10, y: top.y + 4 });
    await expect.poll(s.picked).toEqual(expect.arrayContaining(['od:OD!11', 'od:OD!12', 'od:OD!13']));
    await expect(s.bar).toBeVisible();
    expect(s.moves()).toEqual([]);
    expect(s.errors).toEqual([]);
  });
  test(`S12·D10 ${name} 1280: 이름 글자 잡고 끌면 옮기기 — 폴더 줄 이름 오른쪽 같은 줄에 놓아도 그 폴더`, async ({ page }) => {
    const s = await opener(1280)(page);
    const dst = await s.row('OD!10').boundingBox();
    await s.row('OD!11').dragTo(s.row('OD!10'), { sourcePosition: await nameSpot(s.row('OD!11')), targetPosition: { x: dst.width * 0.7, y: dst.height / 2 } });
    await expect.poll(s.moves).toEqual([{ action: 'move', source: 'od', ids: ['OD!11'], to: 'OD!10', confirm: true }]);
    expect(s.errors).toEqual([]);
  });
  test(`S13 ${name} 1280: 사각형으로 고른 뒤 Esc · 줄 눌러 고른 뒤 Esc = 모두 풀림·막대 닫힘, 메뉴가 열려 있으면 메뉴만 먼저`, async ({ page }) => {
    const s = await opener(1280)(page);
    const p = await s.row('OD!12').locator('.fx-day').boundingBox(), top = await s.row('OD!13').boundingBox();
    await marqueeFrom(page, { x: p.x + p.width / 2, y: p.y + p.height / 2 }, { x: p.x, y: top.y + 4 });
    await expect.poll(async () => (await s.picked()).length).toBeGreaterThanOrEqual(3);
    await blurAll(page);
    await page.keyboard.press('Escape');
    await expect.poll(s.picked).toEqual([]);
    await expect(s.bar).toBeHidden();
    // 줄을 눌러 고른 뒤(Ctrl+누르기 두 줄) — 커서를 목록 밖에 두어도 Esc 한 번에 모두 풀림.
    await s.row('OD!11').click({ modifiers: ['Control'] });
    await s.row('OD!13').click({ modifiers: ['Control'] });
    await expect.poll(s.picked).toEqual(['od:OD!11', 'od:OD!13']);
    await blurAll(page);
    await page.keyboard.press('Escape');
    await expect.poll(s.picked).toEqual([]);
    await expect(s.bar).toBeHidden();
    // 메뉴가 열린 채 Esc = 메뉴만 닫힘(고른 것 그대로), 한 번 더 Esc = 고른 것 풀림.
    await s.row('OD!11').click({ modifiers: ['Control'] });
    await s.row('OD!12').click({ modifiers: ['Control'] });
    await s.row('OD!12').click({ button: 'right' });
    await expect(page.locator('#rowMenu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#rowMenu')).toBeHidden();
    await expect.poll(s.picked).toEqual(['od:OD!11', 'od:OD!12']);
    await page.keyboard.press('Escape');
    await expect.poll(s.picked).toEqual([]);
    expect(s.moves()).toEqual([]);
    expect(s.errors).toEqual([]);
  });
});
test('D10 파일 한 칸 PC 1280: 이름 잡고 끌어 왼쪽 나무 상자 밖 빈 곳(원드라이브 상자 밑)에 놓으면 원드라이브 맨 위로 · 맨 위 줄이 놓을 곳 표시 · 이미 맨 위면 변화 없음', async ({ page }) => {
  const s = await filesPick(page, 1280, false);
  const box = await page.locator('#filesRoot [data-fx-tree] [data-fx-box="od"]').boundingBox(), next = await page.locator('#filesRoot [data-fx-tree] [data-fx-box="gd"]').boundingBox();
  expect(next.y - (box.y + box.height)).toBeGreaterThan(3);
  const gap = { x: box.x + box.width / 2, y: (box.y + box.height + next.y) / 2 };
  const from = await namePoint(s.row('OD!11'));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 6, from.y + 4, { steps: 3 });
  await page.mouse.move(gap.x, gap.y, { steps: 12 });
  await expect(page.locator('#filesRoot [data-fx-tree] [data-fx-box="od"].fx-drop-on')).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(s.moves).toEqual([{ action: 'move', source: 'od', ids: ['OD!11'], to: null, confirm: true }]);
  // 맨 위 폴더(가짜 문서함)를 맨 위 빈 곳에 놓기 = 이미 맨 위라 옮기지 않는다.
  await treeGo(page, 'od', '');
  const top = page.locator('#filesRoot [data-fx-pane-i="0"] [data-fx-list] [data-fx-row="od:OD!1"]');
  await expect(top).toBeVisible();
  const f2 = await namePoint(top);
  await page.mouse.move(f2.x, f2.y);
  await page.mouse.down();
  await page.mouse.move(f2.x + 6, f2.y + 4, { steps: 3 });
  await page.mouse.move(gap.x, gap.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(s.moves().length).toBe(1);
  expect(s.errors).toEqual([]);
});

// 자료실(PC 1280 왼쪽 나무 '자료실 전체' + 목록).
const LIB_FOLDERS = [
  libFolder('fa', 'top-a', { name: '가상 A', sort_order: 1024 }),
  libFolder('fc', 'child-a1', { name: '가상 C', parent_id: 'fa', sort_order: 0 }),
  libFolder('fn', null, { name: '가상 N', sort_order: 2048 }),
  libFolder('fz', null, { name: '가상 Z', sort_order: 3072 }),
];
const LIB_ITEMS = [{ document_id: 'a-1', folder_id: 'fc' }, { document_id: 'n-1', folder_id: 'fa' }];
const lnav = id => `#libraryFolderNav [data-lu-nav="${id}"]`;
const ldoc = id => `#documentList [data-lu-document="${id}"]`;
async function libStd(page) {
  const { s, errors } = await bootLibrary(page, 1280, { folders: LIB_FOLDERS, items: LIB_ITEMS, group: '폴더' });
  await expect(page.locator('#libraryFolderNav')).toBeVisible();
  await treeEnter(page.locator(lnav('')));
  await expect(page.locator(ldoc('a-2'))).toBeVisible();
  // 나무 밑 빈 곳: 왼쪽 나무 칸 아래, 목록 상자 안(어느 줄에도 걸리지 않음).
  const blank = async () => { const n = await page.locator('#libraryFolderNav').boundingBox(), c = await page.locator('#libraryListCard').boundingBox(); expect(c.y + c.height - (n.y + n.height)).toBeGreaterThan(30); return { x: n.x + n.width / 2, y: n.y + n.height + 20 }; };
  return { s, errors, blank, folderOf: id => s.items.find(x => x.document_id === id)?.folder_id || null, parentOf: id => s.folders.find(f => f.id === id)?.parent_id || null,
    line: page.locator('#libraryFolderStatusLine'), picked: () => page.locator('#documentList [data-lu-document][aria-selected="true"], #documentList .lu-row:has(.lu-pick:checked)').count() };
}
async function mouseDrag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 6, from.y + 4, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.move(to.x + 1, to.y, { steps: 2 });
  await page.mouse.up();
}
test('S12·S13 자료실 PC 1280: 자료 줄 날짜·분류 칸에서 끌면 사각형(옮기지 않음) → Esc로 모두 풀림 · 이름 글자를 잡고 끌면 폴더로 옮기기', async ({ page }) => {
  const L = await libStd(page);
  const n = L.s.writes.length;
  const d = await page.locator(`${ldoc('a1-1')} .lu-row-date`).boundingBox(), top = await page.locator(ldoc('a-2')).boundingBox();
  await marqueeFrom(page, { x: d.x + d.width / 2, y: d.y + d.height / 2 }, { x: d.x - 20, y: top.y + 4 });
  await expect(page.locator('#librarySelectBar')).toBeVisible();
  await expect.poll(L.picked).toBe(2);
  expect(L.s.writes.length).toBe(n);
  await blurAll(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#librarySelectBar')).toBeHidden();
  // 분류 칸(이름 왼쪽 작은 꼬리표)도 빈 곳.
  const tag = await page.locator(`${ldoc('a1-1')} .lu-row-tag`).boundingBox();
  await marqueeFrom(page, { x: tag.x + tag.width / 2, y: tag.y + tag.height / 2 }, { x: tag.x + 30, y: top.y + 4 });
  await expect.poll(L.picked).toBe(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('#librarySelectBar')).toBeHidden();
  expect(L.s.writes.length).toBe(n);
  // 이름 글자를 잡고 왼쪽 나무 폴더에 놓으면 옮기기(지금과 같음).
  const fn = await page.locator(lnav('fn')).boundingBox();
  await mouseDrag(page, await namePoint(page.locator(ldoc('a-2'))), { x: fn.x + fn.width * 0.7, y: fn.y + fn.height / 2 });
  await expect.poll(() => L.folderOf('a-2')).toBe('fn');
  expect(L.errors).toEqual([]);
});
test('D10·D11 자료실 PC 1280: 나무 밑 빈 곳에 놓으면 자료실 전체(맨 위) · 이미 맨 위면 쓰기 없음 · 맨 끝 폴더 줄 아래 끝은 순서 바꾸기가 아님', async ({ page }) => {
  const L = await libStd(page);
  // 하위 폴더(가상 A 안 가상 C)를 나무 밑 빈 곳에 → 맨 위로.
  await treeEnter(page.locator(lnav('fa')));
  await expect(page.locator(lnav('fc'))).toBeVisible();
  const c = await page.locator(lnav('fc')).boundingBox(), spot = await L.blank();
  await page.mouse.move(c.x + 60, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + 66, c.y + c.height / 2 + 4, { steps: 3 });
  await page.mouse.move(spot.x, spot.y, { steps: 12 });
  await expect(page.locator('#libraryFolderNav .lu-fnav-root.lu-drop-into')).toHaveCount(1); // '자료실 전체' 줄이 놓을 곳
  await page.mouse.up();
  await expect.poll(() => L.parentOf('fc')).toBeNull();
  await expect(L.line).toContainText('맨 위');
  // 폴더 안 자료(가상 C 안 a-1)를 나무 밑 빈 곳에 → 폴더 밖.
  await treeEnter(page.locator(lnav('fc')));
  await expect(page.locator(ldoc('a-1'))).toBeVisible();
  await mouseDrag(page, await namePoint(page.locator(ldoc('a-1'))), await L.blank());
  await expect.poll(() => L.folderOf('a-1')).toBeNull();
  // 이미 맨 위 폴더(가상 Z)를 빈 곳에 → 쓰기 없음·알림 없음.
  let n = L.s.writes.length;
  await expect(L.line).toContainText('폴더 밖');
  await expect(page.locator(lnav('fz'))).toBeVisible();
  const z = await page.locator(lnav('fz')).boundingBox();
  await mouseDrag(page, { x: z.x + 60, y: z.y + z.height / 2 }, await L.blank());
  await page.waitForTimeout(400);
  expect(L.s.writes.length).toBe(n);
  // 맨 끝 폴더 줄(가상 Z)의 아래 끝에 가상 N을 놓기 = 줄 사이가 아니라 빈 곳 → 이미 맨 위라 쓰기 없음('순서를 바꿨어요' 없음).
  // 나무 맨 아래 '휴지통 N' 줄은 폴더가 아니다 — 그 줄이 밑에 있어도 맨 끝 '폴더' 줄의 규칙은 같다.
  await expect(page.locator('#libraryFolderNav .ft-row').last()).toHaveClass(/ft-trash/);
  const rows = page.locator('#libraryFolderNav .ft-row:not(.ft-trash)'), last = await rows.last().boundingBox(), nn = await page.locator(lnav('fn')).boundingBox();
  await mouseDrag(page, { x: nn.x + 60, y: nn.y + nn.height / 2 }, { x: last.x + 80, y: last.y + last.height - 3 });
  await page.waitForTimeout(400);
  expect(L.s.writes.length).toBe(n);
  await expect(L.line).not.toContainText('순서를 바꿨어요');
  // 줄 사이(가상 Z 아래 끝 — 그 밑에 가상 C 줄이 있음)는 지금처럼 순서 바꾸기.
  const zz = await page.locator(lnav('fz')).boundingBox();
  expect(await rows.last().locator('[data-lu-nav]').getAttribute('data-lu-nav')).not.toBe('fz');
  await mouseDrag(page, { x: nn.x + 60, y: nn.y + nn.height / 2 }, { x: zz.x + 80, y: zz.y + zz.height - 3 });
  await expect.poll(() => L.s.writes.length).toBeGreaterThan(n);
  await expect(L.line).toContainText('순서를 바꿨어요');
  expect(L.errors).toEqual([]);
});

// 노트 폴더 나무(PC 1280): 하위 폴더를 나무 밑 빈 곳에 놓으면 '폴더 없음'(맨 위)으로.
test('D10 노트 폴더 나무 PC 1280: 하위 폴더를 나무 밑 빈 곳에 놓으면 맨 위로 · 맨 위 폴더는 쓰기 없음', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await installViewPrefsServer(page);
  const folders = [
    { id: U(300), workspace_id: 'w', parent_id: null, name: '가상 위', sort_order: 1024, created_at: '2026-10-01T00:00:00Z' },
    { id: U(301), workspace_id: 'w', parent_id: U(300), name: '가상 아래', sort_order: 1024, created_at: '2026-10-01T00:00:00Z' },
    { id: U(302), workspace_id: 'w', parent_id: null, name: '가상 옆', sort_order: 2048, created_at: '2026-10-01T00:00:00Z' },
  ];
  const patches = [];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => {
    const m = r.request().method();
    if (m === 'GET') return r.fulfill({ json: structuredClone(folders) });
    if (m === 'PATCH') { const id = new URL(r.request().url()).searchParams.get('id')?.replace(/^eq\./, ''); const body = r.request().postDataJSON(); patches.push({ id, body }); const f = folders.find(x => x.id === id); if (f) Object.assign(f, body); return r.fulfill({ json: f ? [f] : [] }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  const tree = page.locator('[data-nx-tree]');
  await expect(tree.locator(`[data-reorder-id="f:${U(300)}"]`)).toBeVisible();
  const tog = tree.locator(`[data-reorder-id="f:${U(300)}"] .ft-tog`).first();
  if (await tog.count()) await tog.click(); else await tree.locator(`[data-reorder-id="f:${U(300)}"] .ft-main`).first().dblclick();
  const child = tree.locator(`[data-reorder-id="f:${U(301)}"]`);
  await expect(child).toBeVisible();
  const t = await tree.boundingBox(), lastRow = await tree.locator('.ft-row').last().boundingBox();
  const spot = { x: t.x + t.width / 2, y: Math.min(t.y + t.height - 6, lastRow.y + lastRow.height + 30) };
  expect(spot.y).toBeGreaterThan(lastRow.y + lastRow.height + 2);
  const c = await child.boundingBox();
  await page.mouse.move(c.x + 50, c.y + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.x + 56, c.y + c.height / 2 + 6, { steps: 4 });
  await page.mouse.move(spot.x, spot.y, { steps: 12 });
  await expect(page.locator('[data-nx-tree] [data-nx-outside].nx-drop')).toHaveCount(1);
  await page.mouse.up();
  await expect.poll(() => patches.find(p => p.id === U(301))?.body?.parent_id, { timeout: 5000 }).toBeNull();
  // 저장 요청이 서버에 닿은 것만으로는 화면이 끝나지 않았다: 앱은 저장 답을 받은 뒤 나무를 통째로 다시 그리고(renderList) 그다음 알림을 띄운다.
  // 다시 그리기 전에 다음 줄 자리를 재면 재는 사이 줄이 바뀌어 자리가 null이 된다(STAB2). 알림 = 다시 그리기가 끝난 정해진 상태.
  await expect(page.locator('#kptuNotice')).toContainText('옮겼어요 1개');
  // 맨 위 폴더(가상 옆)를 빈 곳에 = 쓰기 없음.
  const n = patches.length, side = await tree.locator(`[data-reorder-id="f:${U(302)}"]`).boundingBox();
  await page.mouse.move(side.x + 50, side.y + side.height / 2);
  await page.mouse.down();
  await page.mouse.move(side.x + 56, side.y + side.height / 2 + 6, { steps: 4 });
  await page.mouse.move(spot.x, spot.y, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(patches.length).toBe(n);
  expect(errors).toEqual([]);
});

// ---------- T10 펼침 목록 안 폴더 나무(NFD1, 요청 4248) ----------
// 고르기 펼침 목록(메뉴) 안 폴더 나무도 T10: 꺾쇠 = 펼치기·접기만(목록은 열린 채), 이름 = 그 폴더로 거르고 목록 닫힘. 처음 열 때는 고른 폴더까지의 위 폴더만 펼치고
// 나머지는 접힘(저장하지 않음). 키보드 → 펼치기 · ← 접기 · ↑↓ 줄 옮기기 · Enter 고르기. 공용 부품 folder-pick-tree.mjs(공용 나무 줄 + ftBindTreeArrows).
// 화면 표 PICK_MENU_SCREENS: [이름, 노트 보기, 여는 단추]. 새 '폴더 고르기 펼침 목록'이 생기면 한 줄 더한다. 이름·id는 모두 지어낸 것. 서버 쓰기 없음.
async function pickMenuNotes(page, width, noteView) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await installViewPrefsServer(page, { note_view: 'list' });
  await openHome(page);
  const at = '2026-10-05T01:00:00Z';
  const row = (id, title, folder) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text: title + ' 본문', occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: { folder_id: folder }, doc: null, tags: [], props: null });
  const rows = [row('p1', '가상 위 노트', U(11)), row('p2', '가상 아래 노트', U(12)), row('p3', '가상 맨아래 노트', U(13)), row('p4', '가상 옆 노트', U(14))];
  const fd = (n, parent, name, sort) => ({ id: U(n), workspace_id: 'w', parent_id: parent, name, sort_order: sort, created_at: '2026-10-01T00:00:00Z', color: null, note_sort: null, props_def: null, table_view: null });
  const folders = [fd(11, null, '가상 위', 1024), fd(12, U(11), '가상 아래', 1024), fd(13, U(12), '가상 맨아래', 1024), fd(14, null, '가상 옆', 2048)];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: new URL(r.request().url()).searchParams.get('metadata') ? [] : rows.map(x => structuredClone(x)) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(folders) }) : r.fulfill({ status: 500, json: {} }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => r.fulfill({ json: [] }));
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('#basketView [data-note-view="list"]')).toHaveAttribute('aria-pressed', 'true');
  if (noteView === 'calendar') { await page.locator('[data-read-bar-item="calendar"]:visible').click(); await expect(page.locator('#noteRows [data-nt-cal]')).toBeVisible(); }
  const trigger = noteView === 'calendar' ? page.locator('#noteRows [data-nt-folder]') : page.locator('#basketView [data-nt-folder], #basketView [data-nl-ph-folder]').filter({ visible: true });
  await expect(trigger).toHaveCount(1);
  return { errors, trigger };
}
const PICK_MENU_SCREENS = [['노트 목록', 'list'], ['노트 달력', 'calendar']];
for (const [name, noteView] of PICK_MENU_SCREENS) for (const width of [412, 880, 1280]) test(`T10 ${name} ${width}: [폴더 ▾] 펼침 목록 = 꺾쇠로 접고 펴는 나무, 이름 = 거르고 닫힘, 처음엔 고른 폴더 위만 펼침, 키보드 → ← ↑ Enter`, async ({ page }) => {
  const s = await pickMenuNotes(page, width, noteView);
  const menu = page.locator('#noteDocMenu'), tree = menu.locator('[role="tree"]');
  const rowOf = n => tree.locator('.ft-row').filter({ has: page.locator(`[data-nl-folder-set="${n ? U(n) : ''}"]`) });
  const nameOf = n => rowOf(n).locator(':scope > .ft-main'), togOf = n => rowOf(n).locator(':scope > button.ft-tog');
  // ① 처음(아무것도 안 고름): 맨 위 폴더만, 하위는 접힘.
  await s.trigger.click();
  await expect(tree).toBeVisible();
  await expect(tree.locator('.ft-name')).toHaveText(['전체', '가상 위', '가상 옆']);
  await expect(togOf(11)).toHaveAttribute('aria-expanded', 'false');
  await expect(togOf(14)).toHaveCount(0); // 하위 없는 폴더는 꺾쇠 없음
  await expect(nameOf(0)).toBeFocused();
  // ② 꺾쇠 = 펼치기·접기만(목록은 열린 채, 거르기 그대로).
  await togOf(11).click();
  await expect(menu).toBeVisible();
  await expect(tree.locator('.ft-name')).toHaveText(['전체', '가상 위', '가상 아래', '가상 옆']);
  await expect.poll(() => s.trigger.evaluate(el => el.classList.contains('ds-pick') ? el.classList.contains('is-set') : el.getAttribute('aria-pressed') === 'true')).toBe(false); // PILL-A: [폴더 ▾]가 공용 ▾ 상자(.ds-pick)면 고른 표시는 .is-set
  await togOf(11).click();
  await expect(menu).toBeVisible();
  await expect(rowOf(12)).toHaveCount(0);
  await togOf(11).click();
  await togOf(12).click();
  await expect(tree.locator('.ft-name')).toHaveText(['전체', '가상 위', '가상 아래', '가상 맨아래', '가상 옆']);
  const box = await menu.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(900 + 1); // 늘어난 목록도 화면 안
  // ③ 이름 = 그 폴더로 거르고 목록 닫힘.
  await nameOf(12).click();
  await expect(menu).toBeHidden();
  await expect.poll(() => s.trigger.evaluate(el => el.classList.contains('ds-pick') ? el.classList.contains('is-set') : el.getAttribute('aria-pressed') === 'true')).toBe(true); // PILL-A: [폴더 ▾]가 공용 ▾ 상자(.ds-pick)면 고른 표시는 .is-set
  await expect(s.trigger).toContainText('가상 아래');
  if (noteView === 'list') await expect(page.locator('#noteRows [data-nx-note]')).toHaveCount(2); // 아래 + 맨아래
  // ④ 다시 열면: 고른 폴더(가상 아래)까지의 위 폴더만 펼침, 고른 폴더 자신·나머지는 접힘. 고른 줄에서 시작.
  await s.trigger.click();
  await expect(tree.locator('.ft-name')).toHaveText(['전체', '가상 위', '가상 아래', '가상 옆']);
  await expect(togOf(11)).toHaveAttribute('aria-expanded', 'true');
  await expect(togOf(12)).toHaveAttribute('aria-expanded', 'false');
  await expect(rowOf(12)).toHaveAttribute('aria-selected', 'true');
  await expect(nameOf(12)).toBeFocused();
  // ⑤ 키보드: → 펼치기, ← 접기(초점은 이름에), ↑ 위 줄, Enter = 고르기 + 닫힘.
  await page.keyboard.press('ArrowRight');
  await expect(rowOf(13)).toBeVisible();
  await expect(nameOf(12)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(rowOf(13)).toHaveCount(0);
  await expect(nameOf(12)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(nameOf(11)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeHidden();
  await expect(s.trigger).toContainText('가상 위');
  if (noteView === 'list') await expect(page.locator('#noteRows [data-nx-note]')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  expect(s.errors).toEqual([]);
});
