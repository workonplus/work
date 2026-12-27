import { test, expect } from '@playwright/test';
import { openRowMenuOn } from './helpers/finger.mjs'; // PCM5: 넓은 화면·마우스 기기는 폴더 줄 ⋯ 없이 우클릭·꾹 눌러 고른 뒤 [메뉴]
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
import { checkSplit } from './helpers/split-check.mjs';
import { folderSheet, sheetRow, sheetGo, pickInSheet } from './helpers/folder-sheet.mjs';
import { treeEnter } from './helpers/tree-enter.mjs';
import { holdCell } from './helpers/photo-hold.mjs';
// 사진 메뉴 ②(2026-10-29 08:07 요청): [폴더](원드라이브 폴더 나무·폴더 안 사진·여러 장 옮기기·끌어 놓기·되돌리기·우클릭/⋯ 메뉴·새 폴더)와
// [앨범](#태그: 새 앨범에 넣기·앨범 카드·앨범 사진·앨범에서 빼기). 지어낸 Supabase: onedrive-photos(Edge)·app_photo_tags·app_photo_tag_items·app_diary_stars.
// 폭: 폰 412(한 화면씩)·폴드 펼침 884(한 화면씩)·PC 1440(왼쪽 나무 + 오른쪽 격자).
// FOLD-넓은화면 C(S57-21): 왼쪽 나무 | 오른쪽 사진은 PC(1200px~)만. 폴드 펼침 884는 폰과 같은 첫 화면(표지 그림 카드, 같은 이름표·같은 길)이라 폰 쪽 확인을 그대로 탄다.
const barPick = async (page, trigger, name) => { await trigger.click(); await page.locator('#photoBarMenu').getByRole('button', { name, exact: true }).click(); }; // S49-34 PHOTO-아래줄정돈: 더보기·편집 ▾ 안 글자 항목
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const media = (id, parent, day, hour) => ({ id, parent, name: id + '.jpg', day, taken_at: `${day}T${String(hour).padStart(2, '0')}:00:00.000Z`, approx: false, kind: 'photo', screenshot: false, duration_ms: null });
const newest = (a, b) => b.taken_at.localeCompare(a.taken_at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
const out = ({ parent, ...m }) => m;

async function fixture(page, width) {
  const state = {
    folders: [{ id: 'S1', name: '2026', parent_id: 'T' }, { id: 'S2', name: '여행', parent_id: 'T' }, { id: 'S21', name: '제주', parent_id: 'S2' }],
    media: [media('A1', 'T', '2026-10-05', 3), media('A2', 'T', '2026-10-04', 3), media('B1', 'S1', '2026-10-03', 3), media('B2', 'S1', '2026-10-02', 3), media('B3', 'S1', '2026-10-01', 3),
      media('C1', 'S21', '2026-09-20', 3)],
    tags: [], links: [], edge: [], rest: [], errors: [],
  };
  page.on('pageerror', e => state.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) state.errors.push(m.text()); });
  await page.setViewportSize({ width, height: 900 });
  await openHome(page);
  await installViewPrefsServer(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    state.rest.push({ table: 'tags', method: req.method(), body: req.postDataJSON?.() ?? null });
    if (req.method() === 'GET') return r.fulfill({ json: state.tags });
    if (req.method() === 'POST') { const row = { id: 'tag-' + (state.tags.length + 1), name: req.postDataJSON().name, cover_key: null }; state.tags.push(row); return r.fulfill({ status: 201, json: [row] }); }
    if (req.method() === 'DELETE') { const id = q.get('id').replace(/^eq\./, ''); state.tags = state.tags.filter(t => t.id !== id); state.links = state.links.filter(l => l.tag_id !== id); return r.fulfill({ status: 204, body: '' }); }
    return r.fulfill({ status: 204, body: '' });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tag_items', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    if (req.method() === 'GET') return r.fulfill({ json: state.links });
    if (req.method() === 'POST') { const rows = req.postDataJSON(); state.rest.push({ table: 'items', method: 'POST', body: rows }); state.links.push(...rows.map(x => ({ tag_id: x.tag_id, item_key: x.item_key, taken_day: x.taken_day }))); return r.fulfill({ status: 201, body: '' }); }
    if (req.method() === 'DELETE') {
      const keys = (q.get('item_key') || '').replace(/^in\.\(|\)$/g, '').split(',').map(k => k.replace(/^"|"$/g, ''));
      state.rest.push({ table: 'items', method: 'DELETE', keys });
      state.links = state.links.filter(l => !keys.includes(l.item_key));
      return r.fulfill({ status: 204, body: '' });
    }
    return r.fulfill({ status: 400, json: {} });
  });
  const total = id => state.media.filter(m => m.parent === id).length + state.folders.filter(f => f.parent_id === id).reduce((n, f) => n + total(f.id), 0);
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', async r => {
    const body = r.request().postDataJSON();
    if (body.action === 'photo') return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
    state.edge.push(body);
    if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: true, folder: { name: '카메라' }, can_delete: true } });
    if (body.action === 'sync') return r.fulfill({ json: { more: false, indexing: false } });
    if (body.action === 'months') return r.fulfill({ json: { months: { '2026-10': 5, '2026-09': 1 }, total: 6 } });
    if (body.action === 'library') {
      const list = state.media.filter(m => (body.folder_id ? m.parent === body.folder_id : true) && (body.filter === 'star' ? (body.star_ids || []).includes(m.id) : true)).sort(newest);
      return r.fulfill({ json: { items: list.slice(0, body.limit).map(out), next_cursor: null, indexing: false } });
    }
    if (body.action === 'folders-tree') {
      return r.fulfill({ json: { top: { id: 'T', name: '카메라', count: state.media.filter(m => m.parent === 'T').length, total: total('T') },
        folders: state.folders.map(f => ({ ...f, enabled: true, count: state.media.filter(m => m.parent === f.id).length, total: total(f.id) })), indexing: false } });
    }
    if (body.action === 'photos-move') {
      const moved = [];
      for (const id of body.ids) { const m = state.media.find(x => x.id === id); if (m) { moved.push({ id, from: m.parent }); m.parent = body.parent_id; } }
      return r.fulfill({ json: { moved, failed: {} } });
    }
    if (body.action === 'folder-move') { const f = state.folders.find(x => x.id === body.folder_id); if (f) f.parent_id = body.parent_id; return r.fulfill({ json: { ok: true } }); }
    if (body.action === 'folder-create') { const f = { id: 'N' + state.folders.length, name: body.name, parent_id: body.parent_id }; state.folders.push(f); return r.fulfill({ json: { folder: f } }); }
    return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
  });
  return state;
}
// 폭마다 보이는 메뉴(왼쪽 메뉴·☰·아래 [메뉴] 탭)로 연다(공용 도우미).
async function openPhotos(page) {
  await clickView(page, 'photos');
  await expect(page.locator('#photosView')).toBeVisible();
}
const root = page => page.locator('#photosRoot');
const items = page => root(page).locator('[data-photos-open]');
const ids = async page => items(page).evaluateAll(list => list.map(b => b.dataset.photosId));
const hold = (page, locator) => holdCell(page, locator);
const path = page => root(page).locator('.photos-fx-path');

for (const width of [412, 884, 1440]) {
  test(`사진 메뉴 ② 폴더: 폴더 나무·폴더 안 사진·여러 장 옮기기·되돌리기·메뉴·새 폴더 ${width}`, async ({ page }) => {
    const f = await fixture(page, width), wide = width>=1200;
    await openPhotos(page);
    await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
    await expect(page.locator('[data-sf-tools="photos"] [data-photos-view]')).toHaveValue('folders');
    // S51-24: 폰·폴드 '그 폴더만'은 상자 맨 위 위치 줄(위 단계만, 지금 폴더는 바로 아래 머리 줄). PC는 지금 위치 줄 그대로.
    // FILES-폰폴더위로 ②: 폰 [‹]는 위치 줄이 아니라 그 폴더 줄(이름) 맨 앞.
    const at = (...names) => (wide ? ['사진', ...names].join('›') : `${['사진', ...names.slice(0, -1)].join('›')}›`);
    if (wide) await expect(path(page)).toHaveText('사진›카메라');
    // 맨 위 폴더 바로 안 사진(서버 library folder_id). 폰·폴드(FOLDER-나무새기준 ③)는 원드라이브 상자 맨 아래 작은 그림 한 줄.
    if (wide) await expect.poll(() => ids(page)).toEqual(['A1', 'A2']);
    else await expect.poll(() => root(page).locator('[data-photos-strip="o:T"] [data-photos-inline]').count()).toBe(2);
    expect(f.edge.find(b => b.action === 'library' && b.folder_id)).toMatchObject({ folder_id: 'T' });
    if (wide) {
      // PC: 왼쪽 폴더 나무(맨 위 폴더 + 이름순, 폴더마다 장수, 닫힌 폴더 안은 안 보임) + 맨 아래 + 새 폴더.
      const tree = root(page).locator('[data-photos-fx-tree]');
      await expect(tree.locator('.ft-name')).toHaveText(['카메라', '2026', '여행']);
      await expect(tree.locator('.ft-num')).toHaveText(['6', '3', '1']);
      await expect(tree.locator('[data-photos-fx-new]')).toHaveText('+ 새 폴더');
      await tree.locator('[data-photos-fx-tog="S2"]').click();
      await expect(tree.locator('.ft-name')).toHaveText(['카메라', '2026', '여행', '제주']);
      // S69-38 UI-탐색기나무누르기: 이름 누르기 = 그 폴더 열기 + 펼침(하위 폴더가 있는 여행도), 오른쪽에 하위 폴더 줄(제주). 우클릭 [이 폴더로 들어가기]도 같은 곳.
      await treeEnter(tree.locator('[data-photos-fx-open="S2"]'));
      await expect(tree.locator('[data-photos-folder="S2"]')).toHaveClass(/ft-current/);
      await expect(root(page).locator('.photos-fx-pane [data-photos-fx-open="S21"]')).toBeVisible();
      await treeEnter(tree.locator('[data-photos-fx-open="S1"]'));
      await expect(tree.locator('[data-photos-folder="S1"]')).toHaveClass(/ft-current/);
      await path(page).locator('[data-photos-fx-at]').first().click();
      await expect(tree.locator('[data-photos-folder="S1"]')).not.toHaveClass(/ft-current/);
      if (process.env.S57_5_SHOTS) await page.screenshot({ path: `${process.env.S57_5_SHOTS}/photos-pc-${width}-1-press.png` });
      await tree.locator('[data-photos-folder="S1"] .ft-name').click({ button: 'right' });
      await page.locator('#photosFolderMenu').getByRole('button', { name: '이 폴더로 들어가기' }).click();
      await expect(tree.locator('[data-photos-folder="S1"]')).toHaveClass(/ft-current/);
      if (process.env.S57_5_SHOTS) await page.screenshot({ path: `${process.env.S57_5_SHOTS}/photos-pc-${width}-2-entered.png` });
    } else {
      // 폰·폴드(FOLDER-나무새기준 ③): 첫 화면은 상자 나무 — 폴더를 누르면 그 자리에서 하위 폴더 + 처음 몇 장, ⋯ [이 폴더로 들어가기] = 그 폴더만(위치 줄 ‹), 뒤로가기 = 나무(S69-99: 두 손가락은 줄 크기).
      const box = root(page).locator('[data-photos-box="onedrive"]');
      await expect(box.locator('.ft-folder .ft-name')).toHaveText(['2026', '여행']);
      await expect(root(page).locator('[data-photos-fx-tree]')).toHaveCount(0);
      await expect(path(page)).toHaveCount(0);
      await box.locator('[data-photos-ftog="o:S2"]').click();
      await expect(box.locator('.ft-folder .ft-name')).toHaveText(['2026', '여행', '제주']);
      await page.screenshot({ path: `test-results/ft-photos-tree-${width}.png` });
      await expect(path(page)).toHaveCount(0);
      const enterPh = async id => { await openRowMenuOn(box.locator(`.ft-row[data-photos-folder="${id}"]`).first(), '[data-photos-fx-more]'); await page.locator('#photosFolderMenu').getByRole('button', { name: '이 폴더로 들어가기' }).click(); };
      await enterPh('S21');
      await expect(path(page)).toHaveText(at('카메라', '여행', '제주'));
      await expect.poll(() => ids(page)).toEqual(['C1']);
      await page.goBack();
      await expect(path(page)).toHaveCount(0);
      await expect(box.locator('[data-photos-folder="S21"]')).toBeVisible();
      await enterPh('S1');
    }
    await expect(path(page)).toHaveText(at('카메라', '2026'));
    await expect.poll(() => ids(page)).toEqual(['B1', 'B2', 'B3']);
    // 여러 장 고르기 → [📁 옮기기] → 폴더 나무에서 고름 → 원드라이브에서도 옮김(서버 photos-move), 위쪽 '옮겼어요 · 되돌리기'.
    await hold(page, items(page).nth(0));
    await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('1개 선택됨');
    await items(page).nth(1).click();
    await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('2개 선택됨');
    await root(page).locator('[data-photos-act-move]').click();
    // S69-62: [파일] '옮길 곳' 창과 같은 창 — 맨 위 줄 '카메라'(원드라이브 사진 맨 위), 하위는 눌러 펼친다. 지금 폴더는 '지금 여기'(고르면 [여기에 옮기기] 꺼짐).
    const sheet = folderSheet(page);
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.fx-dest-tree [data-fx-dest-pick] .ft-name')).toHaveText(['카메라', '2026', '여행']);
    await expect(sheetRow(page, '2026').locator('.ft-tag')).toHaveText('지금 여기');
    await sheetRow(page, '2026').click();
    await expect(sheetGo(page)).toBeDisabled();
    await sheetRow(page, '여행').click();
    await expect(sheet.locator('.fx-dest-tree [data-fx-dest-pick] .ft-name')).toHaveText(['카메라', '2026', '여행', '제주']);
    expect(f.edge.filter(b => b.action === 'photos-move')).toHaveLength(0);
    await sheetGo(page).click();
    await expect(sheet).toHaveCount(0);
    await expect.poll(() => ids(page)).toEqual(['B3']);
    await expect.poll(() => f.edge.filter(b => b.action === 'photos-move').length).toBe(1); // 화면이 먼저 바뀌고 요청이 간다
    const move = f.edge.filter(b => b.action === 'photos-move');
    expect(move[0]).toMatchObject({ parent_id: 'S2' });
    expect(move[0].ids.slice().sort()).toEqual(['B1', 'B2']);
    await expect(page.locator('.kptu-notice-undo')).toBeVisible();
    await page.locator('.kptu-notice-undo').click();
    await expect.poll(() => f.edge.filter(b => b.action === 'photos-move').length).toBe(2);
    const back = f.edge.filter(b => b.action === 'photos-move')[1];
    expect(back.parent_id).toBe('S1');
    expect(back.ids.slice().sort()).toEqual(['B1', 'B2']);
    await expect.poll(() => ids(page)).toEqual(['B1', 'B2', 'B3']);
    // 폴더 메뉴: PC는 우클릭(공용 context-menu.js), 폰은 ⋯. 새 하위 폴더·이름 바꾸기·옮기기·지우기.
    const fm = page.locator('#photosFolderMenu');
    if (wide) await root(page).locator('[data-photos-fx-tree] [data-photos-folder="S2"] .ft-name').click({ button: 'right' });
    else {
      // 폰: 위치 줄로 맨 위 폴더(= 나무)에 올라가 그 폴더 줄의 ⋯.
      await path(page).getByRole('button', { name: '카메라' }).click();
      await expect(path(page)).toHaveCount(0);
      await openRowMenuOn(root(page).locator('.ft-row[data-photos-folder="S2"]').first(), '[data-photos-fx-more]');
    }
    await expect(fm).toBeVisible();
    await expect(fm.locator('button')).toHaveText(['이 폴더로 들어가기', '새 폴더', '이름 바꾸기', '폴더로 옮기기…', '색 선택…', '위로', '삭제']); // UI-폴더누르기한규칙·UI-폴더이름펼치기(11/24): PC·폰 나무 ⋯ 메뉴 맨 위 [이 폴더로 들어가기]
    await page.keyboard.press('Escape');
    await expect(fm).toBeHidden();
    // + 새 폴더: 지금 폴더(PC 2026, 폰 맨 위 카메라) 안에. 이름 줄에 쓰고 Enter.
    await root(page).locator('[data-photos-fx-new]').click();
    await expect(root(page).locator('[data-photos-name]')).toBeVisible();
    await root(page).locator('[data-photos-name-input]').fill('가을');
    await root(page).locator('[data-photos-name-input]').press('Enter');
    await expect.poll(() => f.edge.find(b => b.action === 'folder-create')).toMatchObject({ parent_id: wide ? 'S1' : 'T', name: '가을' });
    await expect(root(page).locator(`${wide ? "[data-photos-fx-tree] " : ""}[data-photos-folder="N3"] ${wide ? ".ft-name" : ".ft-name"}`)).toHaveText("가을"); // S69-38: PC는 오른쪽 칸에도 하위 폴더 줄이 있어 나무 쪽을 본다
    expect(f.errors).toEqual([]);
  });
}

test('사진 메뉴 ② 폴더 PC 1440: 선택한 사진을 왼쪽 폴더로 끌어 놓기 → 옮김·되돌리기, 사진 우클릭 메뉴 맨 위 [선택]', async ({ page }) => {
  const f = await fixture(page, 1440);
  await openPhotos(page);
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
  const tree = root(page).locator('[data-photos-fx-tree]');
  await tree.locator('[data-photos-folder="S1"] .ft-name').click({ button: 'right' }); // UI-폴더누르기한규칙: 들어가기 = 우클릭 [이 폴더로 들어가기]
  await page.locator('#photosFolderMenu').getByRole('button', { name: '이 폴더로 들어가기' }).click();
  await expect.poll(() => ids(page)).toEqual(['B1', 'B2', 'B3']);
  // 사진 우클릭 = [선택] [별표] [공유] [다운로드] [일기에 넣기](S48-56, SHARE-노트로로 [업데이트로 보내기] 없앰) [폴더로 옮기기…] [앨범에 넣기…] [정보수정](S50-31) [지우기].
  await items(page).nth(2).click({ button: 'right' });
  const pm = page.locator('#photosPhotoMenu');
  await expect(pm).toBeVisible();
  await expect(pm.locator('button')).toHaveText(['선택', '별표', '공유', '다운로드', '일기로', '식물에 넣기', '폴더로 옮기기…', '앨범에 넣기…', '정보 수정', '삭제']);
  await pm.locator('button', { hasText: '선택' }).click();
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('1개 선택됨');
  await items(page).nth(1).click();
  await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('2개 선택됨');
  // 고른 것 중 하나를 잡아 왼쪽 '여행' 폴더에 놓는다.
  await items(page).nth(1).dragTo(tree.locator('[data-photos-folder="S2"] .ft-main'));
  await expect.poll(() => f.edge.filter(b => b.action === 'photos-move').length).toBe(1);
  const move = f.edge.find(b => b.action === 'photos-move');
  expect(move.parent_id).toBe('S2');
  expect(move.ids.slice().sort()).toEqual(['B2', 'B3']);
  await expect.poll(() => ids(page)).toEqual(['B1']);
  await expect(tree.locator('[data-photos-folder="S2"] .ft-num')).toHaveText('3');
  await page.locator('.kptu-notice-undo').click();
  await expect.poll(() => ids(page)).toEqual(['B1', 'B2', 'B3']);
  expect(f.edge.filter(b => b.action === 'photos-move')[1]).toMatchObject({ parent_id: 'S1' });
  expect(f.errors).toEqual([]);
});

// S61-17 FILE-옮긴뒤CtrlZ: 사진·폴더 옮기기의 [되돌리기]는 공용 되돌리기 기록에도 올라 PC Ctrl+Z로 되돌린다(같은 undo 하나, '되돌렸어요: …' 한 줄).
test('사진 [폴더] PC 1280: 사진 옮긴 뒤 Ctrl+Z → 원래 폴더로, 폴더 옮긴 뒤 Ctrl+Z → 원래 자리로', async ({ page }) => {
  const f = await fixture(page, 1280), shots = process.env.S61_17_SHOTS;
  const notice = page.locator('#kptuNotice:not([hidden])'), moves = () => f.edge.filter(b => b.action === 'photos-move');
  await openPhotos(page);
  await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
  const tree = root(page).locator('[data-photos-fx-tree]');
  await treeEnter(tree.locator('[data-photos-fx-open="S1"]'));
  await expect.poll(() => ids(page)).toEqual(['B1', 'B2', 'B3']);
  await items(page).nth(2).click({ button: 'right' });
  await page.locator('#photosPhotoMenu').locator('button', { hasText: '선택' }).click();
  await items(page).nth(1).click();
  await items(page).nth(1).dragTo(tree.locator('[data-photos-folder="S2"] .ft-main'));
  await expect.poll(() => moves().length).toBe(1);
  await expect.poll(() => ids(page)).toEqual(['B1']);
  await expect(notice.locator('.kptu-notice-undo')).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/photos-pc-1280-1-moved.png` });
  await expect(notice).toHaveCount(0, { timeout: 8000 });
  await page.keyboard.press('Control+z');
  await expect.poll(() => moves().length).toBe(2);
  expect(moves()[1].parent_id).toBe('S1');
  expect(moves()[1].ids.slice().sort()).toEqual(['B2', 'B3']);
  await expect.poll(() => ids(page)).toEqual(['B1', 'B2', 'B3']);
  await expect(notice).toContainText('되돌렸어요: 옮기기 2장');
  if (shots) await page.screenshot({ path: `${shots}/photos-pc-1280-2-ctrlz.png` });
  // 폴더 옮기기(⋯ → 옮기기… → 여행) → Ctrl+Z = 원래 부모(카메라)로.
  await tree.locator('[data-photos-folder="S1"] .ft-name').click({ button: 'right' });
  await page.locator('#photosFolderMenu').getByRole('button', { name: '폴더로 옮기기…' }).click();
  await pickInSheet(page, ['여행']);
  await expect.poll(() => f.edge.filter(b => b.action === 'folder-move').length).toBe(1);
  expect(f.edge.find(b => b.action === 'folder-move')).toMatchObject({ folder_id: 'S1', parent_id: 'S2' });
  await expect(notice).toContainText("'2026' 폴더를 옮겼어요");
  await page.locator('body').press('Control+z');
  await expect.poll(() => f.edge.filter(b => b.action === 'folder-move').length).toBe(2);
  expect(f.edge.filter(b => b.action === 'folder-move')[1]).toMatchObject({ folder_id: 'S1', parent_id: 'T' });
  await expect(notice).toContainText("되돌렸어요: 폴더 옮기기 '2026'");
  // 더 되돌릴 것이 없으면 Ctrl+Z는 아무것도 하지 않는다.
  await page.locator('body').press('Control+z');
  await page.waitForTimeout(300);
  expect(f.edge.filter(b => b.action === 'photos-move' || b.action === 'folder-move')).toHaveLength(4);
  expect(f.errors).toEqual([]);
});

for (const width of [412, 1440]) {
  test(`사진 메뉴 ② 앨범: 선택한 사진을 새 앨범에 넣기 → 앨범 카드 → 앨범 사진 → 앨범에서 빼기 ${width}`, async ({ page }) => {
    const f = await fixture(page, width);
    await openPhotos(page);
    await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('albums');
    // S71-25 PHOTO-머리한줄: [새 앨범]은 맨 위 줄 ⋯ 메뉴 안.
    await page.locator('[data-sf-tools="photos"] [data-photos-head-more]').click();
    await expect(page.locator('#photosHeadMenu [data-photos-al-new]')).toHaveText('새 앨범');
    await page.keyboard.press('Escape');
    await expect(root(page).locator('[data-photos-album]')).toHaveCount(0);
    await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('all');
    await expect.poll(() => ids(page)).toEqual(['A1', 'A2', 'B1', 'B2', 'B3', 'C1']);
    await hold(page, items(page).nth(0));
    await items(page).nth(2).click();
    await expect(root(page).locator('[data-photos-sel-count]')).toHaveText('2개 선택됨');
    await barPick(page, root(page).locator('[data-photos-act-more]'), '앨범에 넣기');
    const pick = page.locator('#photosPickMenu');
    await expect(pick).toBeVisible();
    await pick.locator('[data-pick-newtag]').click();
    await root(page).locator('[data-photos-name-input]').fill('#제주');
    await root(page).locator('[data-photos-name-input]').press('Enter');
    await expect.poll(() => f.links.map(l => l.item_key).sort()).toEqual(['A1', 'B1']);
    expect(f.rest.find(x => x.table === 'tags' && x.method === 'POST').body).toMatchObject({ name: '제주' });
    expect(f.rest.find(x => x.table === 'items' && x.method === 'POST').body.every(x => x.tag_id === 'tag-1' && x.source === 'onedrive')).toBe(true);
    await expect(root(page).locator('[data-photos-sel]')).toBeHidden();
    // [앨범]: 카드(#이름·장수) → 누르면 그 앨범 사진(서버 library에 그 사진 id만).
    await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('albums');
    const card = root(page).locator('[data-photos-album="tag-1"]');
    await expect(card.locator('.photos-album-name')).toHaveText('#제주');
    await expect(card.locator('.photos-album-n')).toHaveText('2');
    await card.locator('[data-photos-al-open]').click();
    await expect.poll(() => ids(page)).toEqual(['A1', 'B1']);
    expect(f.edge.filter(b => b.action === 'library').at(-1)).toMatchObject({ filter: 'star' });
    expect(f.edge.filter(b => b.action === 'library').at(-1).star_ids.slice().sort()).toEqual(['A1', 'B1']);
    // 하나 골라 [앨범에서 빼기] → 연결만 지움(사진은 그대로), 되돌리기 있음.
    await hold(page, items(page).nth(1));
    await barPick(page, root(page).locator('[data-photos-act-more]'), '앨범에서 빼기');
    await expect.poll(() => ids(page)).toEqual(['A1']);
    expect(f.rest.find(x => x.table === 'items' && x.method === 'DELETE').keys).toEqual(['B1']);
    await expect(page.locator('.kptu-notice-undo')).toBeVisible();
    // 뒤로가기 = 앨범 목록.
    await page.goBack();
    await expect(root(page).locator('[data-photos-album="tag-1"] .photos-album-n')).toHaveText('1');
    expect(f.errors).toEqual([]);
  });
}

// UI-칸폭끌기전수(요청함 10/30 10:29): PC [폴더]의 폴더 나무 | 사진 사이 경계를 끌어 폭을 바꾸고, 폭은 서버(view_prefs.split_ratio.photos)에 기억한다.
test('사진 메뉴 ② 폴더 PC 1440: 나무 | 사진 경계 끌기·키보드·새로고침 유지·두 번 눌러 기본', async ({ page }) => {
  const server = await installViewPrefsServer(page);
  const f = await fixture(page, 1440);
  const open = async () => {
    await openPhotos(page);
    await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
    await expect(root(page).locator('[data-photos-fx-tree]')).toBeVisible();
    await expect.poll(() => ids(page)).toEqual(['A1', 'A2']);
  };
  await open();
  await checkSplit(page, { container: '#photosRoot .photos-fx.is-wide', left: ':scope>.photos-fx-tree', right: ':scope>.photos-fx-pane', name: 'photos', share: 0.24, server, reopen: open });
  expect(f.errors).toEqual([]);
});

// S52-14 FILES-상자접힘기억: 폰(760 이하) [폴더] 첫 화면의 저장소 상자(원드라이브·폰·구글 드라이브)도 [파일]과 같은 기억 — 서버 view_prefs.box_shut.<기기>.photos(od·ph·gd).
// 상자만 기억(안쪽 폴더 펼침은 기억하지 않음). PC(1200~)는 왼쪽 폴더 나무라 저장소 상자가 없다.
for (const [width, device] of [[412, 'phone']]) {
  test(`사진 [폴더] ${width}: 원드라이브 상자 접기 → 다른 화면 갔다 와도·새로고침해도 접힘, 펼치면 펼친 채(box_shut.${device}.photos)`, async ({ page }) => {
    const f = await fixture(page, width);
    const prefs = await installViewPrefsServer(page);
    const box = () => root(page).locator('[data-photos-box="onedrive"]');
    const tog = () => box().locator('[data-photos-fxbox="onedrive"]');
    const openFolders = async () => { await openPhotos(page); await page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders'); await expect(tog()).toBeVisible(); };
    await openFolders();
    await expect(tog()).toHaveAttribute('aria-expanded', 'true');
    await box().locator('[data-photos-ftog="o:S2"]').click();
    await expect(box().locator('.ft-folder .ft-name')).toHaveText(['2026', '여행', '제주']);
    await tog().click();
    await expect(tog()).toHaveAttribute('aria-expanded', 'false');
    await expect(box().locator('.ft-folder')).toHaveCount(0);
    await expect.poll(() => prefs.value?.box_shut).toEqual({ [device]: { photos: ['od'] } });
    await clickView(page, 'files');
    await expect(page.locator('#photosView')).toBeHidden();
    await openFolders();
    await expect(tog()).toHaveAttribute('aria-expanded', 'false');
    await page.reload();
    await openFolders();
    await expect(tog()).toHaveAttribute('aria-expanded', 'false');
    await tog().click();
    await expect(tog()).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => prefs.value?.box_shut?.[device]?.photos ?? []).toEqual([]);
    // 안쪽 폴더 펼침은 기억하지 않는다: 다시 펼친 상자는 맨 위 폴더만.
    await expect(box().locator('.ft-folder .ft-name')).toHaveText(['2026', '여행']);
    expect(f.errors).toEqual([]);
  });
}
