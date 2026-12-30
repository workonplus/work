// 읽는 글 우클릭(기준표 C2·C3·C7) 화면 표 하나 — standard-interactions.spec.mjs 'C7'과 context-menu-audit.spec.mjs 지키는 표가 함께 쓴다.
// 글을 읽는 화면이 새로 생기면 여기 한 줄 더한다. open(page) = PC 1280에서 그 글을 연 상태로 {errors}를 돌려준다.
// text·title = 글 위·제목(머리)·아래 바탕처럼 누를 자리(선택자), first = 그 메뉴 맨 앞(또는 들어 있어야 할) 항목, want 'browser' = 글 메뉴가 없는 화면(브라우저 메뉴 — 빈자리 메뉴가 뜨면 안 됨).
import {expect} from '@playwright/test';
import {openHome} from './home-entry.mjs';
import {clickView} from './shell-navigation.mjs';
import {bootLibrary} from './library-folder-server.mjs';
import {noteServer, FOLDERS, DOCS, ITEMS, LA, N1} from './library-notes-server.mjs';
import {treeEnter} from './tree-enter.mjs';
import {installTgServer, telegramRows} from './tg-room-day-server.mjs';
import {openSavedDoc, openNewsDoc} from './doc-view.mjs';
import {start as startFiles, openFiles, treeGo, enterRow} from './files-server.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', W = 1280;
const BLANK = ['새 노트', '새 폴더', '파일 업로드', '글 추가', '여러 개 선택'];

export async function openLibraryNote(page, {two = false} = {}) {
  const r = await bootLibrary(page, W, {folders: FOLDERS, items: ITEMS, docs: DOCS, init: {viewPrefs: {library_two: two}}, before: noteServer()});
  await page.locator('#libraryGroupBy').selectOption({label: '폴더'});
  if (two) {
    const pane = page.locator('#documentList [data-lu-pane-i="1"]');
    await pane.locator(`[data-lu-nav="${LA}"]`).click({button: 'right'});
    await page.locator('#luFolderMenu [data-lu-folder-action="enter"]').click();
    await pane.locator(`[data-lu-note="${N1}"]`).click();
  } else {
    await treeEnter(page.locator(`#libraryFolderNav [data-lu-nav="${LA}"]`));
    await page.locator(`#documentList .lu-row[data-lu-note="${N1}"]`).click();
  }
  await expect(page.locator('#documentList [data-lu-note-read]')).toBeVisible();
  return r;
}
async function openTelegramDay(page) {
  await page.setViewportSize({width: W, height: 860});
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page, {beforeLoad: async () => {
    for (const path of ['app_tg_senders', 'app_tg_day_senders']) await page.route(u => u.origin === SB && u.pathname === '/rest/v1/' + path, r => r.fulfill({json: []}));
    await installTgServer(page, {items: telegramRows()});
  }});
  await clickView(page, 'telegram');
  await page.locator('#telegramView [data-tg-rd="room-a|2026-10-06"] .feed-rdb').click();
  await expect(page.locator('#tgDetail [data-tg-daybox] .feed-dl').first()).toBeVisible();
  return {errors};
}
async function openFilesText(page) {
  const {errors} = await startFiles(page, W);
  await openFiles(page, W);
  await treeGo(page, 'od', '');
  await enterRow(page, page.locator('#filesRoot [data-fx-row="od:OD!1"]'));
  await page.locator('#filesRoot [data-fx-row="od:OD!13"]').click();
  await expect(page.locator('#filesRoot [data-fx-prev] .fx-pv-text')).toBeVisible();
  return {errors};
}
export const READ_CTX_SCREENS = [
  {name: '업무 자료 노트', open: p => openLibraryNote(p), menu: '#luMorePanel', first: '수정', spots: ['[data-lu-note-read] [data-lu-nr-text]', '[data-lu-note-read] [data-lu-nr-title]']},
  {name: '업무 자료 노트 두 칸', open: p => openLibraryNote(p, {two: true}), menu: '#luMorePanel', first: '수정', spots: ['[data-lu-pane-i="1"] [data-lu-nr-text]', '[data-lu-pane-i="1"] [data-lu-nr-title]']},
  {name: '텔레그램 그날 요약', open: openTelegramDay, menu: '#rowMenu', first: '수정', spots: ['#tgDetail [data-tg-daybox] .feed-dl', '#tgDetail [data-tg-daybox] .feed-k']},
  {name: '읽을 거리 글', open: p => openNewsDoc(p, W), has: '수정', spots: ['#outsideRoot [data-now-detail] .nd-prose', '#outsideRoot [data-now-detail] .nd-title']},
  {name: '저장한 글', open: p => openSavedDoc(p, W), has: '삭제', spots: ['#readingView [data-rd-prose] p', '#readingView [data-rd-detail] .rd-title']},
  {name: '파일 미리보기', open: openFilesText, want: 'browser', spots: ['#filesRoot [data-fx-prev] .fx-pv-text', '#filesRoot [data-fx-prev] .fx-pv-nm']},
].map(s => ({want: 'app', never: BLANK, ...s}));

// 떠 있는 메뉴의 항목 글자(없으면 빈 줄).
export const shownMenuLabels = page => page.evaluate(() => [...document.querySelectorAll('#luMorePanel,#luAreaMenu,#rowMenu,[role="menu"],[popover]:popover-open,.lu-more-panel')]
  .filter(m => m.getClientRects().length).flatMap(m => [...m.querySelectorAll('button')]).filter(b => b.getClientRects().length).map(b => (b.textContent || '').replace(/F2$/, '').trim()));
