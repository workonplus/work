import { test, expect } from '@playwright/test';
import { start, openFiles, treeGo, enterRow } from './helpers/files-server.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// FILES-천개넘는폴더: 서버는 답 하나를 1,000줄에서 자른다(가짜 서버 server.maxRows — 운영과 같음). 사진 2,300장 폴더가 '사진 1000'으로만 보이고,
// 그 뒤 이름으로 올린 파일이 목록에 없던 고장. 이름·내용은 모두 가짜.
const root = page => page.locator('#filesRoot');
const row = (page, key) => root(page).locator(`[data-fx-row="${key}"]`);
const edgeCalls = (server, action) => server.calls.filter(c => c.what === 'edge' && c.action === action);
const photo = (n, extra = {}) => ({ source: 'od', item_id: 'OD!P' + n, parent_id: 'OD!2', name: `가짜 사진 ${String(n).padStart(4, '0')}.jpg`, is_folder: false, mime: 'image/jpeg', size_bytes: 1000,
  modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null, ...extra });
async function begin(page, width, n = 2300) {
  const { errors, server } = await start(page, width);
  for (let i = 1; i <= n; i++) server.items.push(photo(i));
  server.noPage = true; // 이 파일은 이어 받기 함수(DB 20261223200000)가 아직 없을 때의 옛 길. 새 길은 files-paging.spec.mjs
  await installViewPrefsServer(page);
  await page.reload();
  return { errors, server };
}
async function intoPhotos(page, width) {
  await openFiles(page, width);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!2').first());
  await expect(root(page).locator(':is(.fx-crumb-now, .ft-focus-name)').first()).toHaveText('가짜 사진함');
}
async function intoDocs(page) {
  await openFiles(page, 1280);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!1').first());
  await expect(root(page).locator(':is(.fx-crumb-now, .ft-focus-name)').first()).toHaveText('가짜 문서함');
  await expect(row(page, 'od:OD!13')).toBeVisible();
}
const fold = page => root(page).locator('[data-fx-list] [data-fx-photos="od:OD!2"]');
async function recordNotices(page) {
  await page.addInitScript(() => {
    window.__noticeTexts = [];
    new MutationObserver(list => {
      for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1 && n.matches('.kptu-notice-text')) window.__noticeTexts.push(n.textContent);
    }).observe(document, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => window.__noticeTexts);
}
async function dropFile(page, name, text) {
  const pane = root(page).locator('[data-fx-pane-i="0"]');
  const dt = await page.evaluateHandle(f => { const d = new DataTransfer(); d.items.add(new File([f.text], f.name, { type: f.name.endsWith('.jpg') ? 'image/jpeg' : 'text/plain' })); return d; }, { name, text });
  await pane.dispatchEvent('dragenter', { dataTransfer: dt });
  await pane.dispatchEvent('dragover', { dataTransfer: dt });
  await pane.dispatchEvent('drop', { dataTransfer: dt });
}

for (const width of [1280, 412]) {
  test(`${width}: 사진 2,300장 폴더 — 1,000줄에서 끊기지 않고 모두 센다`, async ({ page }) => {
    test.setTimeout(120000);
    const { errors, server } = await begin(page, width);
    await intoPhotos(page, width);
    // 원래 있던 가짜 현장.jpg까지 2,301장.
    await expect(fold(page)).toHaveText(/사진 2,?301/, { timeout: 20000 });
    await fold(page).click();
    await expect(row(page, 'od:OD!P2300')).toHaveCount(1);
    await expect(row(page, 'od:OD!P1')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

test('1280: 큰 폴더를 처음 열면 첫 쪽을 먼저 보이고(개수는 n+), 다 받은 뒤 한 번에 전체 개수로 바뀐다', async ({ page }) => {
  test.setTimeout(120000);
  const { errors, server } = await begin(page, 1280);
  for (let i = 1; i <= 3; i++) server.items.push(photo(9000 + i, { name: `가짜 기록 ${i}.pdf`, mime: 'application/pdf' }));
  // 둘째 쪽부터(주소에 '이름부터' 조건이 붙은 요청) 붙잡아 둔다.
  let release; const gate = new Promise(r => { release = r; });
  let held = 0;
  await page.route('**/rest/v1/rpc/app_cloud_list**', async route => {
    const b = route.request().postDataJSON?.() || {};
    if (b.p_parent_id === 'OD!2' && new URL(route.request().url()).searchParams.has('name')) { held++; await gate; }
    return route.fallback();
  });
  await intoPhotos(page, 1280);
  await expect.poll(() => held).toBe(1);
  // 첫 쪽(이름 순 앞 500줄)의 줄이 이미 보이고, [사진 n]은 아직 더 있다는 표시.
  await expect(row(page, 'od:OD!P9001')).toBeVisible();
  await expect(fold(page)).toHaveText(/^사진 \d+\+$/);
  release();
  await expect(fold(page)).toHaveText(/사진 2,?301$/, { timeout: 20000 });
  await expect(row(page, 'od:OD!P9001')).toBeVisible();
  expect(errors).toEqual([]);
});

test('1280: 1,000번째 뒤 이름의 파일을 올리면 성공 알림과 함께 목록에 보인다(다시 읽어도 남는다)', async ({ page }) => {
  test.setTimeout(120000);
  const notices = await recordNotices(page);
  const { errors, server } = await begin(page, 1280);
  await intoPhotos(page, 1280);
  await expect(fold(page)).toHaveText(/사진 2,?301/, { timeout: 20000 });
  // 같은 이름이 1,000번째 뒤에 있어도 묻는다(받을 폴더 전부에서 같은 이름을 본다).
  await dropFile(page, '가짜 사진 2222.jpg', '0123456789');
  const askBox = root(page).locator('[data-fx-askbox] .fx-ask');
  await expect(askBox).toContainText('가짜 사진 2222.jpg — 같은 이름이 있어요');
  await askBox.getByRole('button', { name: '건너뛰기' }).click();
  expect(server.jobs).toEqual([]);
  const listReads = () => server.calls.filter(c => c.what === 'app_cloud_list').length, before = listReads();
  await dropFile(page, '가짜 후기.jpg', '0123456789');
  await expect.poll(() => server.jobs.filter(j => j.status === 'done').length, { timeout: 15000 }).toBe(1);
  await expect(fold(page)).toHaveText(/사진 2,?302/);
  await fold(page).click();
  await expect(row(page, 'od:OD!U01')).toHaveCount(1);
  // 파일 하나 올렸다고 2,300줄 폴더를 통째로 다시 받지 않는다(서버 답의 그 줄만 제자리에 넣는다).
  expect(listReads() - before, '올린 뒤 폴더 목록을 다시 읽은 횟수').toBe(0);
  // 다른 폴더에 갔다 와도(색인에서 다시 읽음) 그대로 있다.
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!2').first());
  await expect(fold(page)).toHaveText(/사진 2,?302$/);
  await expect(page.locator('#uploadDock .up-dock-text')).toHaveText('1개 보냄');
  await expect(page.getByText(/못 보냄|올리지 못/)).toHaveCount(0);
  expect((await notices()).filter(t => /못|실패/.test(t))).toEqual([]);
  expect(server.jobs.map(j => j.status)).toEqual(['done']);
  expect(errors).toEqual([]);
});

test('1280: 한 폴더 5,000줄 상한에 닿으면 개수를 딱 떨어지는 수로 보이지 않고(n+) 더 있다고 알린다', async ({ page }) => {
  test.setTimeout(120000);
  const { errors } = await begin(page, 1280, 5200);
  await intoPhotos(page, 1280);
  await expect(fold(page)).toHaveText(/사진 5,?000\+/, { timeout: 30000 });
  await expect(root(page).locator('[data-fx-list] [data-fx-capped]')).toHaveText('이 폴더는 앞 5,000개까지만 보여요');
  expect(errors).toEqual([]);
});

test('1280: 마지막 조각의 답이 끊겼지만 파일은 들어간 올리기 — 실패로 알리지 않고 목록에 보인다(같은 파일이 둘이 되지 않는다)', async ({ page }) => {
  test.setTimeout(120000);
  const notices = await recordNotices(page);
  const { errors, server } = await begin(page, 1280, 0);
  await intoDocs(page);
  server.lastPut = 'lost';
  await dropFile(page, '가짜 후기.txt', '0123456789');
  await expect.poll(() => server.jobs.map(j => j.status).join(), { timeout: 20000 }).toBe('done');
  await expect(row(page, 'od:OD!U01')).toContainText('가짜 후기.txt');
  // 끝 맞추기는 서버가 이름·자리로 찾는다(답을 못 받아 새 파일 id를 모른다). 마지막 조각을 다시 보내지 않는다.
  expect(server.doneBody).toEqual({ action: 'upload_done', confirm: true, id: server.jobs[0].id });
  expect(server.puts.map(p => p.range)).toEqual(['bytes 0-3/10', 'bytes 4-7/10', 'bytes 8-9/10']);
  expect(server.items.filter(i => i.name.startsWith('가짜 후기')).map(i => i.name)).toEqual(['가짜 후기.txt']);
  await expect(page.locator('#uploadDock .up-dock-text')).toHaveText('1개 보냄');
  await expect(page.getByText(/못 보냄|올리지 못/)).toHaveCount(0);
  expect((await notices()).filter(t => /못|실패/.test(t))).toEqual([]);
  expect(errors).toEqual([]);
});

test('1280: 진짜 실패(클라우드가 마지막 조각을 거절) — 계속 실패로 알리고 목록은 그대로', async ({ page }) => {
  test.setTimeout(120000);
  const notices = await recordNotices(page);
  const { errors, server } = await begin(page, 1280, 0);
  await intoDocs(page);
  server.lastPut = 'conflict';
  await dropFile(page, '가짜 후기.txt', '0123456789');
  // 묶음 끝 알림(하단바 위 한 줄)은 실패면 사라지지 않는다.
  await expect(page.locator('#uploadDock .up-dock-text')).toHaveText('1개 못 보냄', { timeout: 20000 });
  expect(server.jobs[0].status).not.toBe('done');
  expect(await notices()).not.toContain('1개 보냄');
  expect(edgeCalls(server, 'upload_done').length, '들어갔는지 서버에 한 번 물었다').toBe(1);
  expect(server.items.some(i => i.name.startsWith('가짜 후기'))).toBe(false);
  await expect(row(page, 'od:OD!13')).toBeVisible();
  await expect(root(page).locator('[data-fx-row]', { hasText: '가짜 후기' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
