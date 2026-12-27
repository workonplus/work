import { test, expect } from '@playwright/test';
import { bootLibrary, libFolder, libDoc, docMenu, press, SB } from './helpers/library-folder-server.mjs';
import { expandLibraryTree, revealLibraryRow } from './helpers/library-tree.mjs';
import { openRowMenuOn } from './helpers/finger.mjs';
import { treeEnter } from './helpers/tree-enter.mjs';
// 요청 5274: 업무 자료 파일 ⋯ [공유] = 파일 자체를 다른 앱으로(폰 앱은 앱 다리 KPTUAppShell — 여기서는 흉내). 이름·내용은 모두 가짜.
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.66';
const DOCS = [libDoc('d2', 'top-a', { file_id: 'FILE_b', file_name: '가상 보고.hwp', title: '가상 보고' }), libDoc('d3', 'top-a', { file_id: 'FILE_c', file_name: '가상 묶음.zip', title: '가상 묶음' })];
const notice = page => page.locator('#kptuNotice:not([hidden]) .kptu-notice-text');
// 폴드 펼침은 줄 ⋯가 없어 꾹 누르기로 연다(finger.mjs).
const openMenu = (page, id) => openRowMenuOn(page.locator(`#documentList .lu-row[data-lu-document="${id}"]`).first(), '[data-lu-menu]');
const panel = page => page.locator('#luMorePanel');
async function bridge(page) {
  await page.addInitScript(() => {
    window.__bridge = [];
    Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: undefined });
    const listeners = [], say = data => setTimeout(() => listeners.forEach(fn => fn({ data })), 0);
    window.KPTUAppShell = {
      postMessage(m) {
        m = String(m); if (!m.startsWith('out:')) return;
        window.__bridge.push(m);
        const step = m.split(':')[1];
        if (step === 'hello') say('out:state:{"v":2}');
        else if (step === 'go') say('out:sent:{"ok":true,"error":""}');
        else if (step !== 'cancel') say(`out:ack:{"ok":true,"step":"${step}","error":""}`);
      },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
    };
  });
}
async function open(page, width) {
  const out = await bootLibrary(page, width, { folders: [libFolder('fa', 'top-a', { name: '가상 A' })], docs: DOCS, items: DOCS.map(d => ({ document_id: d.id, folder_id: 'fa' })), group: '폴더' });
  const calls = [];
  await page.route(`${SB}/functions/v1/workspace-drive**`, r => {
    const u = new URL(r.request().url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 200, headers: cors });
    calls.push(u.searchParams.get('action'));
    if (u.searchParams.get('action') === 'download-token') return r.fulfill({ headers: cors, json: { url: `${SB}/functions/v1/workspace-drive?action=download&t=fake` } });
    return r.fulfill({ headers: cors, contentType: 'application/octet-stream', body: '가짜 글' });
  });
  await expandLibraryTree(page);
  if (width >= 600) await treeEnter(page.locator('#libraryFolderNav [data-lu-nav="fa"]')); else await revealLibraryRow(page, 'd2');
  return { ...out, calls };
}
for (const width of [344, 412, 880]) test.describe(`폰 앱 ${width}`, () => {
  test.use({ userAgent: ANDROID, hasTouch: true, isMobile: true });
  test('⋯ [공유] → 파일을 받아 앱 공유 창으로 · 메뉴 줄은 늘지 않는다 · 못 보내는 종류는 까닭', async ({ page }) => {
    await bridge(page);
    const { errors, calls } = await open(page, width);
    await openMenu(page, 'd2');
    await expect(panel(page)).toBeVisible();
    const names = await panel(page).locator('button').allInnerTexts();
    expect(names.indexOf('공유')).toBe(names.indexOf('다운로드') + 1);
    expect(names.some(t => t.startsWith('분류 바꾸기'))).toBe(false);
    expect(names.length).toBeLessThanOrEqual(12);
    if (process.env.SHARE_SHOTS) await page.screenshot({ path: `${process.env.SHARE_SHOTS}/menu-${width}.png` });
    await panel(page).getByRole('button', { name: '공유', exact: true }).tap();
    await expect.poll(() => page.evaluate(() => window.__bridge.at(-1))).toBe('out:go');
    expect(await page.evaluate(() => JSON.parse(window.__bridge.find(m => m.startsWith('out:begin:')).slice(10)))).toMatchObject({ name: '가상 보고.hwp', mime: 'application/x-hwp' });
    expect(calls).toEqual(['download-token', 'download']);
    await expect(notice(page)).toHaveCount(0);
    await openMenu(page, 'd3');
    await panel(page).getByRole('button', { name: '공유', exact: true }).tap();
    await expect(notice(page)).toContainText('공유 창으로 못 보내요');
    expect(calls).toHaveLength(2);
    expect(errors).toEqual([]);
  });
});
test('PC 1280: 마우스 PC 메뉴에는 [공유]가 없고 [분류 바꾸기…]가 그대로', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {} }); });
  const { errors } = await open(page, 1280);
  await press(page, docMenu(page, 'd2'), 1280);
  await expect(panel(page).getByRole('button', { name: '분류 바꾸기…' })).toBeVisible();
  await expect(panel(page).getByRole('button', { name: '공유', exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
