import { test, expect } from '@playwright/test';
import { navClick } from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { folderSheet, sheetRow, sheetGo } from './helpers/folder-sheet.mjs';
// PHOTO-빈폰폴더(요청 4195):
// ① 사진 '옮길 곳' 창 안에서 지금 고른 폰 폴더 아래에 [새 폴더] → 이름 → 만든 폴더가 바로 골라져 [여기에 옮기기] 한 번으로 끝난다.
//    빈 이름·같은 이름(대소문자 무시)·쓸 수 없는 글자는 막는다(창은 그대로).
// ② 사진 [폴더] 보기에서 만든 새 폴더는 사진 0장이어도 보이고, 새로고침해도 남는다(서버 화면 기억 view_prefs.phone_folders_new — 기기 저장 없음).
//    사진이 들어가 폰 목록에 나타나면 그 경로는 서버 기억에서 지운다.
// 네트워크 없음(지어낸 서버·지어낸 앱 다리), 사진은 1×1 그림.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.46';
const KEY = 'PhoneKeyForTest_0123456789';
const CAM = 'DCIM/Camera/', TG = 'Pictures/Telegram/';
const PHONE = [
  { id: '1', name: 'IMG_1.jpg', day: '2026-10-31', taken_at: '2026-10-31T03:00:00.000Z', size_bytes: 10, folder: CAM },
  { id: '2', name: 'TG_2.jpg', day: '2026-10-30', taken_at: '2026-10-30T03:00:00.000Z', size_bytes: 20, folder: TG },
].map(m => ({ ...m, approx: false, kind: 'photo', width: 10, height: 10, duration_ms: null, screenshot: false, uploaded_at: m.taken_at }));

async function fixture(page, initial = {}, { extraFolders = [] } = {}) {
  const state = { errors: [] };
  page.on('pageerror', e => state.errors.push(e.message));
  await page.addInitScript(() => { window.KPTUOdWarm = { run: () => null }; });
  // 앱 다리 흉내(0.4.1+ 폴더 바꾸기 가능): 보낸 말을 남기고, 폰 폴더 바꾸기('photos:op:')에는 성공으로 답한다.
  await page.addInitScript(key => {
    const listeners = [];
    window.__photoSent = [];
    const say = data => setTimeout(() => listeners.forEach(fn => fn({ data })), 0);
    const prev = window.KPTUAppShell;
    window.KPTUAppShell = {
      postMessage(m) {
        window.__photoSent.push(String(m));
        if (m === 'photos:hello' || m === 'photos:ask') say(`photos:state:{"access":"full","key":"${key}","trash":true,"hide":true,"ops":true,"manage":true}`);
        if (String(m).startsWith('photos:op:')) { const op = JSON.parse(String(m).slice('photos:op:'.length)); say(`photos:done:${JSON.stringify({ ok: true, count: (op.ids || []).length || 1, error: null, path: op.to || null })}`); }
        prev?.postMessage?.(m);
      },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); prev?.addEventListener?.(type, fn); },
    };
  }, KEY);
  const prefs = await installViewPrefsServer(page, { photo_sources_phone: { onedrive: false, phone: true }, photo_sources_pc: { onedrive: false, phone: true }, ...initial });
  await openHome(page, { beforeLoad: async () => {
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_photo_tags', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/onedrive-photos', r => {
      const body = r.request().postDataJSON();
      if (body.action === 'status') return r.fulfill({ json: { configured: true, connected: false } });
      return r.fulfill({ status: 400, json: { error: 'action_invalid' } });
    });
    await page.route('**/__phone/**', r => {
      const u = new URL(r.request().url());
      if (!u.pathname.includes(`/__phone/${KEY}/`)) return r.fulfill({ status: 404, body: '' });
      if (u.pathname.endsWith('/page')) {
        const folder = u.searchParams.get('folder');
        const list = PHONE.filter(m => folder === null || m.folder === folder);
        return r.fulfill({ json: { items: list.map(({ folder: _f, ...m }) => m), next: null, total: list.length } });
      }
      if (u.pathname.endsWith('/folders')) return r.fulfill({ json: { folders: [
        { id: CAM, name: 'Camera', count: 1, cover: PHONE[0] },
        { id: TG, name: 'Telegram', count: 1, cover: PHONE[1] },
        ...extraFolders,
      ] } });
      if (u.pathname.endsWith('/months')) return r.fulfill({ json: { months: { '2026-10': PHONE.length } } });
      if (u.pathname.endsWith('/days')) return r.fulfill({ json: { days: {} } });
      if (u.pathname.includes('/thumb/')) return r.fulfill({ status: 200, contentType: 'image/png', body: PNG });
      return r.fulfill({ status: 404, body: '' });
    });
  } });
  return { state, prefs };
}
async function openPhotos(page, width) {
  if (width <= 760) { await page.locator('.mobile-tabs [data-menu-id="files"]:visible').click(); await page.locator('#appView [data-menu-sub-tabs] [data-view="photos"]:visible').click(); }
  else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name: '사진', exact: true }));
  await expect(page.locator('#photosView')).toBeVisible();
}
const folderView = page => page.locator('[data-sf-tools="photos"] [data-photos-view]').selectOption('folders');
const phoneRow = (page, path) => page.locator(`#photosRoot [data-photos-pf="${path}"]`);
const notice = page => page.locator('#kptuNotice');
const sent = page => page.evaluate(() => window.__photoSent.filter(m => m.startsWith('photos:op:')));
// 사진 한 장(ph:1)을 크게 보고 [메뉴] → '폴더로 옮기기…' → '옮길 곳' 창.
async function openMoveSheet(page) {
  await page.locator('#photosRoot [data-photos-id="ph:1"]').click();
  const viewer = page.locator('[data-diary-viewer]');
  await expect(viewer).toBeVisible();
  await viewer.locator('.diary-viewer-actions [data-strip-act="more"]').click();
  await page.locator('#photoBarMenu, #shareMenu').getByRole('button', { name: '폴더로 옮기기…', exact: true }).click();
  await expect(folderSheet(page)).toBeVisible();
  await expect(folderSheet(page).locator('#fdSheetTitle')).toHaveText('1개 옮길 곳');
}
// 창 [새 폴더] → 이름 칸(창 안에 붙는 작은 묻기) → [만들기].
async function sheetMkdir(page, name) {
  const mk = folderSheet(page).locator('[data-fx-dest-mkdir]');
  await expect(mk).toBeEnabled();
  await mk.click();
  const field = page.locator('#kptuAskField');
  await expect(field).toBeVisible();
  await field.fill(name);
  await page.locator('.kptu-ask-input').getByRole('button', { name: '만들기', exact: true }).click();
}

for (const [label, width, height] of [['폰 412', 412, 915], ['PC 1280', 1280, 900]]) {
  test.describe(label, () => {
    test.use({ viewport: { width, height }, userAgent: ANDROID, hasTouch: width < 761, isMobile: width < 761 });

    test('옮길 곳 창 안에서 고른 폴더 아래 새 폴더 → 바로 골라짐 → [여기에 옮기기] 한 번', async ({ page }) => {
      const { state, prefs } = await fixture(page);
      await openPhotos(page, width);
      await expect(page.locator('#photosRoot [data-photos-id="ph:1"]')).toBeVisible();
      await openMoveSheet(page);
      // 맨 위 '이 폰'에는 만들 수 없다(폴더를 하나 고른 뒤에만).
      await sheetRow(page, '이 폰').click();
      await expect(folderSheet(page).locator('[data-fx-dest-mkdir]')).toBeDisabled();
      await sheetRow(page, 'DCIM').click();
      await sheetRow(page, 'Camera').click();
      await sheetMkdir(page, '바다');
      // 만든 폴더가 나무에 보이고 골라진 채, 아래 줄 경로가 그 폴더.
      await expect(sheetRow(page, '바다')).toBeVisible();
      await expect(sheetRow(page, '바다')).toHaveAttribute('aria-current', 'true');
      await expect(folderSheet(page).locator('.fx-dest-at')).toHaveText('이 폰 › DCIM › Camera › 바다');
      expect(await sent(page)).toEqual([]);
      await expect(sheetGo(page)).toBeEnabled();
      if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/made-folder-sheet-${width}.png` });
      await sheetGo(page).click();
      await expect(folderSheet(page)).toHaveCount(0);
      await expect.poll(() => sent(page)).toEqual([`photos:op:${JSON.stringify({ op: 'move', ids: ['1'], to: 'DCIM/Camera/바다/' })}`]);
      await expect(notice(page)).toContainText('옮겼어요');
      // 옮겨 넣었으니 서버 기억의 새 폴더 경로는 지운다(이제 폰 사진첩이 원본).
      await expect.poll(() => prefs.value?.phone_folders_new ?? null).toBeNull();
      expect(state.errors).toEqual([]);
    });

    test('옮길 곳 창 [새 폴더]: 빈 이름·같은 이름·쓸 수 없는 글자는 막고 창은 그대로', async ({ page }) => {
      const { state, prefs } = await fixture(page);
      await openPhotos(page, width);
      await expect(page.locator('#photosRoot [data-photos-id="ph:1"]')).toBeVisible();
      await openMoveSheet(page);
      await sheetRow(page, 'DCIM').click();
      await sheetMkdir(page, '   ');
      await expect(notice(page)).toContainText('폴더 이름을 입력해 주세요');
      await sheetMkdir(page, 'camera');
      await expect(notice(page)).toContainText('같은 이름 폴더가 있어요');
      await sheetMkdir(page, 'a/b');
      await expect(notice(page)).toContainText('폴더 이름을 확인해 주세요');
      await expect(folderSheet(page)).toBeVisible();
      await expect(folderSheet(page).locator('.fx-dest-at')).toHaveText(/^이 폰 › DCIM/);
      expect(prefs.value?.phone_folders_new).toBeUndefined();
      expect(await sent(page)).toEqual([]);
      expect(state.errors).toEqual([]);
    });
  });
}

test.describe('폰 412 [폴더] 보기', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID, hasTouch: true, isMobile: true });

  test('만든 새 폴더는 사진 0장이어도 보이고, 새로고침해도 남는다(서버 기억)', async ({ page }) => {
    const { state, prefs } = await fixture(page);
    await openPhotos(page, 412);
    await folderView(page);
    await expect(phoneRow(page, CAM)).toBeVisible();
    await page.locator('#photosRoot [data-photos-pf-new]').click();
    await page.locator('[data-photos-name-input]').fill('여행');
    await page.locator('[data-photos-name-ok]').click();
    await expect(phoneRow(page, 'Pictures/여행/')).toBeVisible();
    await expect.poll(() => prefs.value?.phone_folders_new).toEqual(['Pictures/여행/']);
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/made-folder-tree-412.png` });
    await page.reload();
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
    if (!(await page.locator('#photosView').isVisible())) await openPhotos(page, 412);
    await folderView(page);
    await expect(phoneRow(page, 'Pictures/여행/')).toBeVisible();
    expect(state.errors).toEqual([]);
  });

  test('사진이 들어가 폰 목록에 나타난 경로는 서버 기억에서 지운다', async ({ page }) => {
    const { state, prefs } = await fixture(page, { phone_folders_new: ['Pictures/여행/', 'DCIM/새 폴더/'] }, { extraFolders: [{ id: 'Pictures/여행/', name: '여행', count: 1, cover: PHONE[1] }] });
    await openPhotos(page, 412);
    await folderView(page);
    await expect(phoneRow(page, 'DCIM/새 폴더/')).toBeVisible();
    await expect.poll(() => prefs.value?.phone_folders_new).toEqual(['DCIM/새 폴더/']);
    expect(state.errors).toEqual([]);
  });
});

// 요청 #4195 추가(검증 판정 '남은 문제'): 사진이 있는 폴더(Camera) 아래 만든 빈 폴더(바다)는 [폴더] 나무에서 바로 보여야 한다.
// 전: 폰·폴드 나무는 Camera가 접힌 채라 바다가 0줄(Camera를 눌러야 보임). 후: 만들 때 위 폴더들을 열어 바로 보임. 폰 412·폴드 펼침 884.
for (const width of [412, 884]) {
  test.describe(`${width} 사진 있는 폴더 아래 만든 빈 폴더`, () => {
    test.use({ viewport: { width, height: 915 }, userAgent: ANDROID, hasTouch: true, isMobile: true });
    test('옮길 곳 창에서 Camera 아래 만든 바다는, 옮기지 않고 닫아도 [폴더] 나무에서 바로 보인다', async ({ page }) => {
      const { state } = await fixture(page);
      await openPhotos(page, width);
      await expect(page.locator('#photosRoot [data-photos-id="ph:1"]')).toBeVisible();
      await openMoveSheet(page);
      await sheetRow(page, 'DCIM').click();
      await sheetRow(page, 'Camera').click();
      await sheetMkdir(page, '바다');
      await expect(sheetRow(page, '바다')).toHaveAttribute('aria-current', 'true');
      await page.keyboard.press('Escape');
      await expect(folderSheet(page)).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(page.locator('[data-diary-viewer]')).toBeHidden();
      await folderView(page);
      await expect(phoneRow(page, CAM)).toBeVisible();
      await expect(phoneRow(page, 'DCIM/Camera/바다/')).toBeVisible();
      expect(state.errors).toEqual([]);
    });
  });
}
