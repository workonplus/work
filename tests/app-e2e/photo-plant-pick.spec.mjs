import { test, expect } from '@playwright/test';
import { photoPlant, garden2, plants2, ANDROID, cell, viewer, sheet, notice, openPickFromViewer } from './helpers/photo-plant-server.mjs';
import { note, U } from './helpers/wardrobe-server.mjs';
import { holdCell } from './helpers/photo-hold.mjs';

// PLANTPICK(요청 #4187, 사용자 2026-12-20): 사진을 보다가 [식물에 넣기] — 크게 보기 한 장·고른 여러 장, 이미 있는 사진, 새 식물, 되돌리기, 뒤로가기(판만 닫힘), 세 출처, 정보 칸 '식물' 줄.
const SIZES = [['폰 412', 412, 860], ['폴드 펼침 690', 690, 840], ['PC 1280', 1280, 900]];
const picks = page => sheet(page).locator('[data-pp-pick]');
const pick = (page, n) => sheet(page).locator(`[data-pp-pick="${U(n)}"]`);
const texts = page => picks(page).locator('b');
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const shown = page => viewer(page).locator('[data-diary-viewer-count]');
const openShot = async (page, id) => { await cell(page, id).click(); await expect(viewer(page)).toBeVisible(); };
const marksOf = (srv, n) => Object.values(srv.row(U(n)).metadata.plant_photos || {}).sort();
const selectTwo = async (page, a, b) => { await holdCell(page, cell(page, a)); await cell(page, b).click(); await expect(page.locator('[data-photos-sel-count]')).toHaveText('2개 선택됨'); };
const pickFromBar = async page => { await page.locator('[data-photos-act-share]').click(); await page.locator('#shareMenu').getByRole('button', { name: '식물에 넣기', exact: true }).click(); await expect(picks(page).first()).toBeVisible(); };

for (const [label, width, height] of SIZES) test.describe(label, () => {
  test('크게 보기 한 장: 최근에 넣은 식물 먼저·두 묶음·찾기 → 찍은 날 기록, 보던 자리 그대로, 되돌리기', async ({ page }) => {
    const srv = await photoPlant(page, { width, height });
    await openShot(page, 'O2'); await expect(shown(page)).toHaveText('2 / 4');
    await openPickFromViewer(page);
    await expect(sheet(page).locator('.pp-group h4')).toHaveText(['내 식물 3', '길에서 본 식물 1']);
    await expect(texts(page)).toHaveText(['가상 선인장', '가상 몬스테라', '가상 고무나무', '가상 들꽃']);
    expect(await over(page)).toBeLessThanOrEqual(1);
    await sheet(page).locator('[data-pp-find]').fill('고무'); await expect(texts(page)).toHaveText(['가상 고무나무']);
    await pick(page, 202).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(notice(page)).toContainText('가상 고무나무에 넣었어요');
    await expect(shown(page)).toHaveText('2 / 4'); // 보던 사진 그대로
    const [rec] = srv.live(U(202)), [file] = srv.row(U(202)).attachments;
    expect(rec).toMatchObject({ day: '2026-10-05', marks: [], photo_files: [file.drive_file_id] });
    expect(file.taken_at).toBe('2026-10-05T02:00:00.000Z');
    expect(marksOf(srv, 202)).toEqual(['onedrive:O2']);
    await notice(page).getByRole('button', { name: '되돌리기' }).click();
    await expect(notice(page)).toContainText('되돌렸어요');
    expect(srv.live(U(202))).toEqual([]); expect(srv.row(U(202)).attachments).toEqual([]); expect(marksOf(srv, 202)).toEqual([]);
    await expect(shown(page)).toHaveText('2 / 4');
    expect(srv.errors).toEqual([]);
  });

  test('뒤로가기·Esc: 판만 닫히고 크게 보기와 보던 사진은 그대로, 아무것도 저장하지 않음', async ({ page }) => {
    const srv = await photoPlant(page, { width, height });
    await openShot(page, 'O1');
    await openPickFromViewer(page); await page.goBack();
    await expect(sheet(page)).toHaveCount(0); await expect(viewer(page)).toBeVisible(); await expect(shown(page)).toHaveText('1 / 4');
    await openPickFromViewer(page); await page.keyboard.press('Escape');
    await expect(sheet(page)).toHaveCount(0); await expect(viewer(page)).toBeVisible();
    await page.goBack(); await expect(viewer(page)).toHaveCount(0); await expect(cell(page, 'O1')).toBeVisible();
    expect(srv.s.uploads).toBe(0); expect(srv.t.writes).toEqual([]); expect(srv.errors).toEqual([]);
  });

  test('여러 장: 고른 뒤 [공유] 메뉴 → 날짜마다 기록 한 줄, 다 들어가면 고르기 풀림', async ({ page }) => {
    const srv = await photoPlant(page, { width, height });
    await holdCell(page, cell(page, 'O1')); await cell(page, 'O2').click(); await cell(page, 'O3').click();
    await pickFromBar(page);
    await expect(sheet(page).locator('.bottom-sheet-head b')).toHaveText('식물에 넣기 · 사진 3장');
    await pick(page, 206).click();
    await expect(notice(page)).toContainText('가상 들꽃에 3장 넣었어요');
    const rows = srv.live(U(206)).map(r => [r.day, r.photo_files.length]).sort();
    expect(rows).toEqual([['2026-09-20', 1], ['2026-10-05', 2]]);
    expect(marksOf(srv, 206)).toEqual(['onedrive:O1', 'onedrive:O2', 'onedrive:O3']);
    await expect(page.locator('[data-photos-sel]')).toBeHidden(); await expect(cell(page, 'O1')).toBeVisible();
    expect(srv.errors).toEqual([]);
  });

  test('새 식물: 구분을 고르기 전에는 못 넣음 → 길에서 본 식물로 만들고 넣기, 되돌리면 식물도 없어짐', async ({ page }) => {
    const srv = await photoPlant(page, { width, height });
    await openShot(page, 'O3'); await openPickFromViewer(page);
    await sheet(page).locator('[data-pp-new]').click();
    const make = sheet(page).locator('[data-pp-make]');
    await sheet(page).locator('[data-pp-name]').fill('가상 민들레');
    await expect(sheet(page).locator('[data-pp-group][aria-pressed="true"]')).toHaveCount(0); await expect(make).toBeDisabled();
    await sheet(page).locator('[data-pp-group="1"]').click(); await expect(make).toBeEnabled();
    expect(await over(page)).toBeLessThanOrEqual(1);
    await make.click();
    await expect(notice(page)).toContainText('가상 민들레에 넣었어요');
    const made = srv.s.notes.find(n => n.title === '가상 민들레');
    expect(made.props).toEqual({ p_plant009: 'o_seen0001' }); // 구분만(들인 날은 짐작하지 않음)
    expect(srv.live(made.id).map(r => r.day)).toEqual(['2026-09-20']);
    await notice(page).getByRole('button', { name: '되돌리기' }).click(); await expect(notice(page)).toContainText('되돌렸어요');
    expect(srv.s.notes.some(n => n.id === made.id)).toBe(false); expect(srv.live(made.id)).toEqual([]);
    expect(srv.errors).toEqual([]);
  });
});

test('이미 있는 사진은 다시 넣지 않고 \'이미 있어요\', 섞여 있으면 없는 것만 넣음', async ({ page }) => {
  const srv = await photoPlant(page);
  await openShot(page, 'O1'); await openPickFromViewer(page); await pick(page, 202).click();
  await expect(notice(page)).toContainText('가상 고무나무에 넣었어요');
  await openPickFromViewer(page); await expect(pick(page, 202)).toContainText('이미 있어요'); await pick(page, 202).click();
  await expect(notice(page)).toContainText('이미 있어요 · 가상 고무나무'); await expect(notice(page).getByRole('button', { name: '되돌리기' })).toHaveCount(0);
  expect(srv.s.uploads).toBe(1); expect(srv.live(U(202))).toHaveLength(1);
  await page.keyboard.press('Escape'); await expect(viewer(page)).toHaveCount(0);
  await selectTwo(page, 'O1', 'O3'); await pickFromBar(page); await pick(page, 202).click();
  await expect(notice(page)).toContainText('가상 고무나무에 1장 넣었어요 · 1장은 이미 있어요');
  expect(srv.s.uploads).toBe(2); expect(srv.live(U(202))).toHaveLength(2); expect(srv.errors).toEqual([]);
});

test('식물 화면에서 직접 넣어 둔 같은 사진(이름·찍은 초 같음)도 이미 있는 것으로 본다', async ({ page }) => {
  const srv = await photoPlant(page); srv.row(U(202)).attachments = [{ drive_file_id: 'own1', file_name: 'O1.jpeg', mime_type: 'image/jpeg', size: 9, taken_at: '2026-10-05T03:00:00.000Z' }];
  await openShot(page, 'O1'); await openPickFromViewer(page); await pick(page, 202).click();
  await expect(notice(page)).toContainText('이미 있어요'); expect(srv.s.uploads).toBe(0); expect(srv.errors).toEqual([]);
});

test('사진 메뉴(우클릭) [식물에 넣기] · 동영상에는 없음', async ({ page }) => {
  const srv = await photoPlant(page), menu = page.locator('#photosPhotoMenu');
  await cell(page, 'V1').click({ button: 'right' }); await expect(menu).toBeVisible(); await expect(menu.getByRole('button', { name: '식물에 넣기' })).toHaveCount(0);
  await page.keyboard.press('Escape'); await expect(menu).toBeHidden();
  await cell(page, 'O3').click({ button: 'right' }); await menu.getByRole('button', { name: '식물에 넣기', exact: true }).click();
  await pick(page, 201).click(); await expect(notice(page)).toContainText('가상 몬스테라에 넣었어요');
  expect(srv.row(U(201)).attachments.map(f => f.drive_file_id).slice(0, 2)).toEqual(['f1', 'f2']); // 대표 사진은 그대로
  expect(srv.errors).toEqual([]);
});

test('구글 드라이브 사진도 된다', async ({ page }) => {
  const srv = await photoPlant(page, { gdrive: true });
  await expect(page.locator('#photosRoot [data-photos-id="gd:G1"]')).toBeVisible();
  await openShot(page, 'gd:G1'); await openPickFromViewer(page); await pick(page, 202).click();
  await expect(notice(page)).toContainText('가상 고무나무에 넣었어요');
  expect(marksOf(srv, 202)).toEqual(['gdrive:gd:G1']); expect(srv.live(U(202))[0].day).toBe('2026-10-03'); expect(srv.errors).toEqual([]);
});

test.describe('폰 앱', () => {
  test.use({ userAgent: ANDROID, hasTouch: true });
  test('폰 사진도 된다', async ({ page }) => {
    const srv = await photoPlant(page, { width: 412, height: 860, app: true });
    await expect(cell(page, 'ph:71')).toBeVisible();
    await openShot(page, 'ph:71'); await openPickFromViewer(page); await pick(page, 202).click();
    await expect(notice(page)).toContainText('가상 고무나무에 넣었어요');
    expect(marksOf(srv, 202)).toEqual(['phone:ms:71']); expect(srv.live(U(202))[0].day).toBe('2026-10-04'); expect(srv.errors).toEqual([]);
  });
});

test('정보 칸 \'식물\' 줄: 넣으면 생기고 누르면 그 식물로, 식물 목록 요청은 한 번뿐', async ({ page }) => {
  const srv = await photoPlant(page), dd = viewer(page).locator('[data-strip-plants]');
  await openShot(page, 'O1'); expect(srv.reads).toHaveLength(0); // 정보 칸을 열기 전에는 묻지 않음
  await viewer(page).locator('[data-strip-act="more"]').click(); await page.locator('#photoBarMenu').getByRole('button', { name: '정보', exact: true }).click();
  await expect(viewer(page).locator('[data-strip-original]')).toBeVisible(); await expect(dd).toHaveCount(0);
  await openPickFromViewer(page); await pick(page, 202).click(); await expect(dd).toHaveText('가상 고무나무');
  await page.keyboard.press('ArrowRight'); await expect(shown(page)).toHaveText('2 / 4'); await expect(dd).toHaveCount(0);
  await page.keyboard.press('ArrowLeft'); await expect(shown(page)).toHaveText('1 / 4'); await expect(dd).toHaveText('가상 고무나무');
  expect(srv.reads).toHaveLength(1);
  await dd.getByRole('button').click();
  await expect(page.locator('#plantsView [data-lw-title]')).toHaveValue('가상 고무나무'); await expect(page.locator('#plantsView [data-lp-day="2026-10-05"] [data-lp-photo]')).toHaveCount(1);
  expect(srv.errors).toEqual([]);
});

test('알림 [식물 보기] → 그 식물 기록, 뒤로가기면 사진 화면', async ({ page }) => {
  const srv = await photoPlant(page, { width: 412, height: 860 });
  await openShot(page, 'O1'); await openPickFromViewer(page); await pick(page, 206).click();
  await notice(page).getByRole('button', { name: '식물 보기' }).click();
  await expect(page.locator('#plantsView [data-lw-title]')).toHaveValue('가상 들꽃');
  await page.goBack(); await expect(page.locator('#photosView')).toBeVisible(); // 표준 동작 B1: 한 번에 사진으로
  expect(srv.errors).toEqual([]);
});

test('올리기가 실패하면 기록을 남기지 않고 [다시], 기록이 실패하면 붙인 사진도 뺀다', async ({ page }) => {
  const srv = await photoPlant(page);
  srv.s.fail.add('upload'); await openShot(page, 'O1'); await openPickFromViewer(page); await pick(page, 202).click();
  await expect(notice(page)).toContainText('가상 고무나무에 넣지 못했어요'); expect(srv.live(U(202))).toEqual([]);
  srv.t.fail.add('POST'); await notice(page).getByRole('button', { name: '다시', exact: true }).click();
  await expect.poll(() => srv.s.uploads).toBe(2); await expect(notice(page)).toContainText('가상 고무나무에 넣지 못했어요');
  expect(srv.row(U(202)).attachments).toEqual([]); expect(srv.live(U(202))).toEqual([]);
  await notice(page).getByRole('button', { name: '다시', exact: true }).click();
  await expect(notice(page)).toContainText('가상 고무나무에 넣었어요'); expect(srv.live(U(202))).toHaveLength(1); expect(srv.errors).toEqual([]);
});

test('식물이 하나도 없으면 빈 판에서 새 식물로 시작(식물 폴더도 함께 생김)', async ({ page }) => {
  const srv = await photoPlant(page, { folders: [], notes: [], rows: [] });
  await openShot(page, 'O1'); await viewer(page).locator('[data-diary-share]').click(); await page.locator('#shareMenu').getByRole('button', { name: '식물에 넣기' }).click();
  await expect(sheet(page)).toContainText('아직 식물이 없어요');
  await sheet(page).locator('[data-pp-new]').click(); await sheet(page).locator('[data-pp-name]').fill('가상 허브'); await sheet(page).locator('[data-pp-group="0"]').click(); await sheet(page).locator('[data-pp-make]').click();
  await expect(notice(page)).toContainText('가상 허브에 넣었어요'); expect(srv.s.folders).toHaveLength(1); expect(srv.errors).toEqual([]);
});

test('지난 식물(PLANTPAST): 맨 아래 접힌 묶음, 내 식물 수에는 없고 펼치거나 찾으면 사유·날짜와 함께 나와 그대로 넣을 수 있음', async ({ page }) => {
  const R = 'p_past0001', D = 'p_past0002', folders = garden2(); folders[0].props_def = [...folders[0].props_def, { id: R, name: '보낸 사유', type: 'select', options: [{ id: 'o_past0002', name: '나눔', color: 3 }] }, { id: D, name: '보낸 날', type: 'date' }];
  const srv = await photoPlant(page, { width: 412, height: 860, folders, notes: [...plants2(), note(U(207), '가상 율마', U(1), { props: { [R]: 'o_past0002', [D]: '2026-05-03' } })] });
  await openShot(page, 'O2'); await openPickFromViewer(page); const past = sheet(page).locator('[data-pp-past]');
  await expect(sheet(page).locator('.pp-group h4')).toHaveText(['내 식물 3', '길에서 본 식물 1']); await expect(past.locator('summary')).toHaveText('지난 식물 1'); await expect(sheet(page).locator('.pp-group').last()).toHaveAttribute('data-pp-past', '');
  await expect(pick(page, 207)).toBeHidden(); await past.locator('summary').click(); await expect(pick(page, 207)).toContainText('나눔 · 2026. 5. 3.'); await past.locator('summary').click(); await expect(pick(page, 207)).toBeHidden();
  await sheet(page).locator('[data-pp-find]').fill('율마'); await expect(pick(page, 207)).toBeVisible(); await pick(page, 207).click();
  await expect(notice(page)).toContainText('가상 율마에 넣었어요'); expect(srv.row(U(207)).props).toEqual({ [R]: 'o_past0002', [D]: '2026-05-03' }); expect(srv.errors).toEqual([]);
});

// 요청 #4942 뒤: 대표에서 뺀 사진(metadata.plant_cover_off)은 고르는 판에도 대표로 보이지 않는다 — 목록·상세와 같은 읽기(plantCover).
test('식물 고르는 판: 대표에서 뺀 사진은 안 보이고 다음 사진, 모두 뺐으면 새싹 그림', async ({ page }) => {
  const att = id => ({ drive_file_id: id, file_name: `${id}.png`, mime_type: 'image/png', size: 70 });
  const notes = plants2().map(n => (n.id === U(201) ? { ...n, attachments: [att('x1'), att('x2')], metadata: { ...n.metadata, plant_cover_off: ['x1'] } }
    : n.id === U(202) ? { ...n, attachments: [att('x3')], metadata: { ...n.metadata, plant_cover_off: ['x3'] } } : n));
  const srv = await photoPlant(page, { notes });
  await openShot(page, 'O2'); await openPickFromViewer(page);
  await expect(pick(page, 201).locator('[data-diary-photo]')).toHaveAttribute('data-diary-photo', 'x2');
  await expect(pick(page, 202).locator('[data-diary-photo]')).toHaveCount(0);
  await expect(pick(page, 202).locator('.pp-pic svg')).toHaveCount(1);
  expect(srv.errors).toEqual([]);
});
