import { test, expect } from '@playwright/test';
import { start, openFiles, treeGo, enterRow } from './helpers/files-server.mjs';
import { screenFind } from './helpers/screen-find.mjs';
// FILES-클라우드탐색기 ④(docs/design/files-explorer.md, 사용자 결정 F1~F9 11/02): 메뉴 '파일'(?view=files).
// 색인 목록 · 폴더 들어가기·위치 줄·위 폴더 · 찾기(이름 + 자료실 글자) · 미리보기(사진·PDF·오피스 → PDF·글) · 갱신(바뀐 줄만) · 폰 첫 화면 나무(S50-33).
// 서버는 흉내 낸다(시계 2026-10-06 10:00 서울, home-entry.mjs). 파일·폴더 이름은 모두 가짜.
const root = page => page.locator('#filesRoot');
const row = (page, key) => root(page).locator(`[data-fx-row="${key}"]`);
const rows = page => root(page).locator('[data-fx-list] [data-fx-row]');
const noWideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const names = page => rows(page).locator(':is(.fx-name, .ft-name)').allTextContents();

test('폰 412(S51-12 FOLDER-나무새기준): 첫 화면은 상자 나무 — 최근·별표·큰 파일·저장소 상자, 폴더는 그 자리 펼치기, ⋯ 그 폴더만(위치 길), 뒤로가기는 나무로', async ({ page, context }) => {
  test.setTimeout(90000);
  const { errors, server } = await start(page, 412);
  await openFiles(page, 412);
  const tree = root(page).locator('[data-fx-tree]');
  // 첫 화면: 나무. 탭 줄·위치 줄 제목 없음.
  await expect(tree).toBeVisible();
  await expect(root(page).locator('[data-fx-tab]')).toHaveCount(0);
  await expect(root(page).locator('.fx-top [data-fx-crumb]')).toBeHidden();
  // '최근' 상자(최근 바뀐 파일) → 별표·큰 파일 → 저장소마다 상자(머리 = 저장소 그림 + 이름). 맞춤 글자·단추는 없다(S70-26, 저절로만).
  await expect(tree.locator('[data-fx-box="recent"] .ft-box-toggle')).toHaveText('최근');
  await expect(tree.locator('[data-fx-shelf] .ft-name')).toHaveText(['별표', '큰 파일']);
  // S51-25: 별표 아이콘은 그림 문자 대신 공용 SVG(글자 없음).
  await expect(tree.locator('[data-fx-shelf="starred"] .ft-ico svg')).toHaveCount(1);
  await expect(tree.locator('[data-fx-shelf="starred"] .ft-ico')).toHaveText('');
  await expect(tree.locator('[data-fx-shelf="starred"] .ft-num')).toHaveText('1개');
  await expect(tree.locator('[data-fx-box-tog]')).toHaveText(['원드라이브', '구글 드라이브']);
  await expect(root(page).locator('[data-fx-sync]')).toHaveCount(0);
  // S70-57: 화면 안 찾기 칸은 없고 앱 머리 줄 맨 위 칸이 '파일에서 찾기'(폰은 돋보기). 출처 단추는 위 줄 작은 정사각.
  await expect(root(page).locator('input[type="search"]')).toHaveCount(0);
  await expect(page.locator('#gsScreenInput')).toHaveAttribute('placeholder', '드라이브에서 찾기');
  const chip = await page.locator('[data-fx-srcs] [data-fx-src="od"]').boundingBox(); // V93-FT1: 폰은 앱 머리 줄
  expect(chip.width).toBeLessThanOrEqual(30);
  expect(server.calls.filter(c => c.what === 'app_cloud_find_in').map(c => c.body.p_shelf).sort()).toEqual(['recent', 'starred']);
  expect(server.calls.find(c => c.what === 'edge' && c.action === 'status').auth).toMatch(/^Bearer /);
  expect(await noWideScroll(page)).toBe(true);
  await expect.poll(() => server.calls.filter(c => c.action === 'sync').length).toBeGreaterThan(0);

  // 폴더를 누르면 화면이 바뀌지 않고 그 자리에서 하위 폴더·파일까지 펼침(맨 위 단계는 넉넉한 줄·굵은 이름).
  const folder = tree.locator('[data-fx-fold="od:OD!1"]');
  await expect.poll(async () => { const b = await folder.boundingBox().catch(() => null); return b ? b.height >= 43 && b.height <= 46 : null; }).toBe(true);
  await folder.locator('.ft-main').click();
  await expect(tree.locator('[data-fx-fold="od:OD!10"]')).toBeVisible();
  await expect(tree.locator('[data-ft-parent="od:OD!1"] [data-fx-tfile]')).toHaveCount(3);
  await expect(tree).toBeVisible();
  // 파일 줄을 누르면 상세 창 없이 바로 열기(S73-121 FILES-누르면열기 — 클라우드 보기 주소를 새 창으로).
  await context.route('https://example.org/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>가짜</p>' }));
  const popup = context.waitForEvent('page');
  await tree.locator('[data-fx-box="od"] [data-fx-tfile="od:OD!11"]').click();
  await expect.poll(async () => (await popup).url()).toBe('https://example.org/fake-open');
  expect(server.calls.find(c => c.action === 'open-url')?.body).toEqual({ action: 'open-url', source: 'od', id: 'OD!11' });
  await expect(root(page).locator('[data-fx-prev]')).toBeHidden();
  await expect(tree).toBeVisible();
  // ⋯ [이 폴더로 들어가기] → 그 폴더만(같은 자리에 목록 + 위치 길 ‹ 원드라이브 › 가짜 문서함). S69-99: 두 손가락은 줄 크기.
  await folder.locator('[data-fx-tmenu]').click();
  await page.locator('#rowMenu').getByRole('button', { name: '이 폴더로 들어가기' }).click();
  await expect(tree).toBeHidden();
  await expect(row(page, 'od:OD!11')).toBeVisible();
  await expect(root(page).locator(':is(.fx-crumb-step, .ft-focus-step)')).toHaveText(['원드라이브']);
  await expect(root(page).locator(':is(.fx-crumb-now, .ft-focus-name)')).toHaveText('가짜 문서함');
  await expect.poll(() => names(page)).toEqual(['가짜 2026', '가짜 메모.txt', '가짜 안내문.pdf', '가짜 예산표.xlsx']);
  await expect.poll(() => new URL(page.url()).searchParams.get('at')).toBe('od:OD:1');
  // FILES-폰폴더위로 ①: 그 안에서 하위 폴더로 내려가면 뒤로가기 한 번 = 한 단계 위(들어온 폴더), 한 번 더 = 펼친 자리 그대로 나무.
  await enterRow(page, row(page, 'od:OD!10'));
  await expect(root(page).locator(':is(.fx-crumb-now, .ft-focus-name)')).toHaveText('가짜 2026');
  await page.goBack();
  await expect(root(page).locator(':is(.fx-crumb-now, .ft-focus-name)')).toHaveText('가짜 문서함');
  await expect.poll(() => new URL(page.url()).searchParams.get('at')).toBe('od:OD:1');
  await page.goBack();
  await expect(tree).toBeVisible();
  await expect(tree.locator('[data-fx-fold="od:OD!10"]')).toBeVisible();
  await expect(page.locator('#filesView')).toBeVisible();
  // ★ 별표 줄 → 별표 목록, ‹ 로 나무.
  await tree.locator('[data-fx-shelf="starred"]').click();
  await expect.poll(() => names(page)).toEqual(['가짜 예산표.xlsx']);
  await root(page).locator('[data-fx-up]').click();
  await expect(tree).toBeVisible();
  // 나무에서 뒤로가기는 이전 화면(목록 자리가 남지 않음).
  await page.goBack();
  await expect(page.locator('#filesView')).toBeHidden();
  expect(errors).toEqual([]);
});

for (const width of [884, 1440]) {
  test(`${width}: 나무·목록${width >= 1200 ? '·미리보기 세 칸' : ' 두 칸'} — 폴더 들어가기·찾기(자료실 글자)·오피스 미리보기·갱신은 바뀐 줄만`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors, server } = await start(page, width);
    await openFiles(page, width);
    const tree = root(page).locator('[data-fx-tree]');
    await expect(tree).toBeVisible();
    // 나무(S51-25 FOLDER-PC나무, 자료실 모양): 묶음 상자(별표·큰 파일) + 저장소마다 상자. 별표 줄에는 개수. 세모 없음.
    await expect(tree.locator('[data-fx-shelf] .ft-name')).toHaveText(['별표', '큰 파일']);
    await expect(tree.locator('[data-fx-shelf="starred"] .ft-num')).toHaveText('1개');
    // S50-20 FOLDER-나무아이콘: 별표·큰 파일은 별·문서(공용 SVG), 저장소는 로고, 폴더는 폴더 아이콘.
    await expect(tree.locator('[data-fx-shelf] .ft-ico svg')).toHaveCount(2);
    await expect(tree.locator('.ft-box-head .ft-box-ico svg')).toHaveCount(2);
    await expect(tree.locator('[data-fx-box-tog]')).toHaveText(['원드라이브', '구글 드라이브']);
    await expect(tree).not.toContainText(/[▸▾]/);
    // 첫 화면(S50-33): 켜진 첫 저장소(원드라이브) 맨 위. [최근]·탭 줄은 없다.
    await expect(tree.locator('[data-fx-go="od"][data-fx-id=""]')).toHaveAttribute('aria-current', 'true');
    await expect(root(page).locator('[data-fx-tab]')).toHaveCount(0);
    await expect(row(page, 'od:OD!1')).toBeVisible();
    await expect(tree.locator('[data-fx-go="od"][data-fx-id="OD!1"] .ft-num')).toHaveCount(0);
    await enterRow(page, row(page, 'od:OD!1'));
    await expect.poll(() => names(page)).toEqual(['가짜 2026', '가짜 메모.txt', '가짜 안내문.pdf', '가짜 예산표.xlsx']);
    await expect(root(page).locator(':is(.fx-crumb-step, .ft-focus-step)')).toHaveText(['원드라이브']);
    expect(server.calls.find(c => c.what === 'app_cloud_trail').body).toEqual({ p_source: 'od', p_item_id: 'OD!1' });
    // 정렬: 크기(큰 것부터), 폴더는 늘 위.
    await root(page).locator('[data-fx-sort]').selectOption('size:desc'); // UI-머리눌러정렬: 칸과 방향을 함께 고른다
    await expect.poll(() => names(page)).toEqual(['가짜 2026', '가짜 안내문.pdf', '가짜 예산표.xlsx', '가짜 메모.txt']);
    // 오피스(F4): PC 넓은 폭 오른쪽 칸은 서버가 PDF로 바꾼 것(preview)을 그린다. 폴드(마우스)는 S73-121부터 한 번 누르기 = 고르기만(상세 창 없음).
    await row(page, 'od:OD!12').click();
    const prev = root(page).locator('[data-fx-prev]');
    if (width >= 1200) {
      await expect(prev).toBeVisible();
      await expect(prev.locator('canvas.fx-page')).toHaveCount(1, { timeout: 20000 });
      expect(server.calls.find(c => c.action === 'preview')?.body).toMatchObject({ source: 'od', id: 'OD!12' });
      // PC: 미리보기는 목록 옆 칸(목록이 그대로 보인다). 키보드 ↑↓로 고르면 옆 칸이 바뀐다.
      await expect(rows(page).first()).toBeVisible();
      await row(page, 'od:OD!12').focus();
      await page.keyboard.press('ArrowDown');
      await expect(prev.locator('.fx-pv-nm')).toHaveText('가짜 메모.txt');
      await expect(prev.locator('.fx-pv-text')).toHaveText('가짜 메모 첫 줄\n둘째 줄');
      expect(server.calls.some(c => c.action === 'media-url' && c.body.id === 'OD!13')).toBe(true);
    } else {
      await expect(row(page, 'od:OD!12')).toHaveAttribute('aria-selected', 'true');
      await expect(prev).toBeHidden();
    }
    // 갱신: 서버가 돌려준 바뀐 줄만 입힌다(이름 바뀜·새 파일·지운 파일). 목록을 다시 읽지 않는다.
    // S70-26: 누르는 단추는 없다 — 창으로 돌아올 때(1분 지났으면) 저절로 맞춘다.
    server.pendingSync = { changed: [{ source: 'od', item_id: 'OD!13', parent_id: 'OD!1', name: '가짜 메모 새이름.txt', is_folder: false, mime: 'text/plain', size_bytes: 3000, modified_at: '2026-10-06T00:30:00Z', hash: null, trashed: false }], removed: [{ source: 'od', id: 'OD!11' }] };
    const lists = () => server.calls.filter(c => c.what === 'app_cloud_list' && c.body.p_parent_id === 'OD!1').length;
    const before = lists();
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    await page.clock.setFixedTime(new Date('2026-10-06T01:05:00Z'));
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); });
    await expect.poll(() => names(page)).toEqual(['가짜 2026', '가짜 예산표.xlsx', '가짜 메모 새이름.txt']);
    expect(server.calls.filter(c => c.action === 'sync').at(-1).body).toEqual({ action: 'sync' });
    expect(lists()).toBe(before);
    // 찾기: 이름 + 자료실이 이미 읽은 글자(F7), 두 클라우드 함께, 경로 함께.
    await (await screenFind(page)).fill('협약');
    await expect(rows(page)).toHaveCount(1);
    await expect(row(page, 'gd:gdDoc1').locator('.fx-tag')).toHaveText('업무 자료 · 글자 맞음');
    await expect(row(page, 'gd:gdDoc1').locator('.fx-path')).toHaveText('구글 드라이브 › 가짜 업무 공간');
    await expect(root(page).locator(':is(.fx-crumb-now, .ft-focus-name)')).toHaveText('찾은 것 1 · 이름 0 · 업무 자료 글자 1');
    expect(server.calls.filter(c => c.what === 'app_cloud_find_in').at(-1).body).toEqual({ p_sources: ['od', 'gd'], p_query: '협약', p_shelf: null, p_limit: 300 });
    expect(await noWideScroll(page)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('1440: 사진 미리보기는 공용 그림 칸(큰 썸네일), 줄 우클릭 [새 창에서 열기]는 클라우드 보기 주소를 새 창으로', async ({ page, context }) => {
  test.setTimeout(60000);
  const { errors, server } = await start(page, 1440);
  await openFiles(page, 1440);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!2'));
  // LIB-사진숨김(S60-10): 사진은 [사진 1]을 눌러 펼친 작은 그림 칸에서 연다(같은 줄 단추).
  await root(page).locator('[data-fx-list] [data-fx-photos]').click();
  await row(page, 'od:OD!20').click();
  const prev = root(page).locator('[data-fx-prev]');
  await expect(prev.locator('.fx-pv-imgbox')).toHaveAttribute('data-img-state', 'shown');
  expect(server.calls.find(c => c.action === 'thumb' && c.body.size === 'large').body).toEqual({ action: 'thumb', source: 'od', id: 'OD!20', size: 'large' });
  // S51-20 ①: 목록 줄의 사진은 작은 그림(small)을 따로 받는다.
  expect(server.calls.find(c => c.action === 'thumb' && c.body.size === 'small').body).toEqual({ action: 'thumb', source: 'od', id: 'OD!20', size: 'small' });
  await context.route('https://example.org/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>가짜</p>' }));
  const popup = context.waitForEvent('page');
  // S70-72: PC 넓은 폭 상세 칸에는 동작 줄이 없다 — 상세 칸의 [열기]는 줄 우클릭 [새 창에서 열기]로 옮겼다.
  await expect(prev.locator('[data-fx-open]')).toHaveCount(0);
  await row(page, 'od:OD!20').click({ button: 'right' });
  await page.locator('#rowMenu').getByRole('button', { name: '새 창에서 열기', exact: true }).click();
  await expect.poll(async () => (await popup).url()).toBe('https://example.org/fake-open');
  expect(server.calls.find(c => c.action === 'open-url').body).toEqual({ action: 'open-url', source: 'od', id: 'OD!20' });
  expect(errors).toEqual([]);
});

test('412: 연결된 클라우드가 없으면 한 줄만, 맞추기를 부르지 않는다', async ({ page }) => {
  const { errors, server } = await start(page, 412, { connected: { od: false, gd: false } });
  await openFiles(page, 412);
  await expect(root(page).locator('[data-fx-list]')).toContainText('연결된 클라우드 없음');
  await page.waitForTimeout(300);
  expect(server.calls.filter(c => c.action === 'sync')).toHaveLength(0);
  expect(errors).toEqual([]);
});

test('1440: 폴더를 열면 그 폴더만 클라우드에서 바로 읽어 색인에 없던 파일도 보임(한 폴더에 한 번)', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, server } = await start(page, 1440);
  server.directItems = [{ source: 'od', item_id: 'OD!15', parent_id: 'OD!1', name: '가짜 직접읽기.docx', is_folder: false, mime: null, size_bytes: 2048,
    modified_at: '2026-10-02T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null }];
  await openFiles(page, 1440);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!1'));
  await expect(root(page).locator(':is(.fx-crumb-now, .ft-focus-name)')).toHaveText('가짜 문서함');
  await expect.poll(() => names(page)).toContain('가짜 직접읽기.docx');
  // 맨 위(id 없음)와 가짜 문서함, 폴더마다 한 번씩만.
  const asked = server.calls.filter(c => c.action === 'folder').map(c => `${c.body.source}:${c.body.id ?? ''}`);
  expect(asked.filter(k => k === 'od:OD!1')).toHaveLength(1);
  expect(new Set(asked).size).toBe(asked.length);
  expect(errors).toEqual([]);
});

// S50-14 FILES-다안나옴 → S70-26: 실패·이어 받기 남음은 글자 없이 다음 차례에 다시. 이어 받을 쪽이 남으면 곧바로 이어 받는다.
test('PC 1280: 이어 받기가 남으면 저절로 이어 받고, 화면에 맞춤 글자는 없다', async ({ page }) => {
  const { errors, server } = await start(page, 1280);
  server.syncReply = { od: { more: true, done: false } };
  await openFiles(page, 1280);
  await expect.poll(() => server.calls.filter(c => c.action === 'sync').length).toBe(1);
  server.syncReply = { od: { more: false, done: true } };
  await expect.poll(() => server.calls.filter(c => c.action === 'sync').length, { timeout: 10000 }).toBe(2);
  await expect(root(page).locator('[data-fx-sync]')).toHaveCount(0);
  await expect(root(page)).not.toContainText('맞추기');
  expect(errors).toEqual([]);
});
