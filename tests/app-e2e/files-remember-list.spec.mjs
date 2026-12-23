import { test, expect } from '@playwright/test';
import { start, openFiles, treeGo } from './helpers/files-server.mjs';
// FILES-기억목록(요청 #4266): 원드라이브·구글 드라이브 폴더를 다시 열면 서버 응답을 기다리지 않고 전에 읽은 목록(서버 색인에서 받은 것)을 바로 보이고,
// 새로 읽은 뒤 차이가 있으면 바뀐 줄만 제자리에서 고친다(같은 줄은 같은 DOM 노드). 새로 읽는 동안 칸 머리 가는 줄, 실패하면 목록 그대로 + 한 줄 안내.
// 서버·클라우드는 흉내(폴더·파일 이름은 모두 가짜).
const root = page => page.locator('#filesRoot');
const row = (page, key) => root(page).locator(`[data-fx-row="${key}"]`).first();

// 색인 읽기(app_cloud_list) 응답을 붙잡아 두는 문. open()이면 흘려보내고, fail()이면 500으로 실패시킨다.
async function holdList(page) {
  const gate = { held: false, waiters: [], failNext: false };
  await page.route('**/rest/v1/rpc/app_cloud_list**', async route => {
    if (!gate.held) return route.fallback();
    await new Promise(r => gate.waiters.push(r));
    if (gate.failNext) return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ code: 'XX000', message: 'fake down' }) });
    return route.fallback();
  });
  return {
    hold: () => { gate.held = true; },
    waiting: () => gate.waiters.length,
    open: ({ fail = false } = {}) => { gate.failNext = fail; gate.held = false; const w = gate.waiters.splice(0); for (const r of w) r(); },
  };
}

async function enterFolder(page, width) {
  await treeGo(page, 'od', 'OD!1');
  await expect(row(page, 'od:OD!11')).toBeVisible();
}
// 폴더에서 나와(폰은 뒤로가기 = 나무, 넓은 화면은 나무의 저장소 맨 위) 다시 들어갈 준비.
async function leaveFolder(page, width) {
  if (width < 600) { await page.goBack(); await expect(root(page).locator('[data-fx-tree]')).toBeVisible(); }
  else { await root(page).locator('[data-fx-tree] [data-fx-go="od"][data-fx-id=""]').first().click(); await expect(row(page, 'od:OD!2')).toBeVisible(); }
}

for (const width of [412, 884, 1280]) {
  test(`${width}: 다시 연 폴더는 기억한 목록을 서버 응답 전에 보이고, 새 목록과 다른 줄만 바꾼다(같은 줄은 같은 노드)`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors, server } = await start(page, width);
    const gate = await holdList(page);
    await openFiles(page, width);
    await enterFolder(page, width);
    await leaveFolder(page, width);

    // 서버가 그 사이 바뀜: 파일 하나 더해지고, 하나는 이름이 바뀜. 색인 응답은 붙잡아 둔다.
    server.items.push({ source: 'od', item_id: 'OD!15', parent_id: 'OD!1', name: '가짜 새 파일.txt', is_folder: false, mime: 'text/plain', size_bytes: 10, modified_at: '2026-10-06T00:30:00Z', hash: null, trashed: false, starred: false, library_doc_id: null });
    server.items.find(i => i.item_id === 'OD!13').name = '가짜 메모 고침.txt';
    gate.hold();
    await treeGo(page, 'od', 'OD!1');
    // 응답을 붙잡은 채로도 기억한 줄이 보인다(빈 회색 줄이 아님) + 칸 머리 가는 줄.
    await expect.poll(() => gate.waiting()).toBeGreaterThan(0);
    await expect(row(page, 'od:OD!11')).toBeVisible();
    await expect(row(page, 'od:OD!13')).toContainText('가짜 메모.txt');
    await expect(row(page, 'od:OD!15')).toHaveCount(0);
    await expect(root(page).locator('[data-fx-wait]:not([hidden]) [data-wait]')).toHaveCount(1); // 칸 머리 가는 줄(높이 0 칸 위에 그려짐)
    // 지금 줄 노드에 표시를 붙여 둔다(그대로 남는지 볼 것).
    await page.evaluate(() => { for (const k of ['od:OD!11', 'od:OD!12']) document.querySelector(`#filesRoot [data-fx-row="${k}"]`).__keep = k; });

    gate.open();
    await expect(row(page, 'od:OD!15')).toBeVisible();
    await expect(row(page, 'od:OD!13')).toContainText('가짜 메모 고침.txt');
    const kept = await page.evaluate(() => ['od:OD!11', 'od:OD!12'].map(k => document.querySelector(`#filesRoot [data-fx-row="${k}"]`)?.__keep || null));
    expect(kept).toEqual(['od:OD!11', 'od:OD!12']);
    await expect(root(page).locator('[data-fx-wait]:not([hidden])')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test(`${width}: 새로 읽기가 실패하면 기억한 목록을 그대로 두고 한 줄 안내, [다시]로 맞춘다`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors, server } = await start(page, width);
    const gate = await holdList(page);
    await openFiles(page, width);
    await enterFolder(page, width);
    await leaveFolder(page, width);
    server.items.find(i => i.item_id === 'OD!13').name = '가짜 메모 고침.txt';
    gate.hold();
    await treeGo(page, 'od', 'OD!1');
    await expect.poll(() => gate.waiting()).toBeGreaterThan(0);
    gate.open({ fail: true });
    const note = root(page).locator('[data-fx-stale]');
    await expect(note).toBeVisible();
    await expect(row(page, 'od:OD!11')).toBeVisible();
    await expect(row(page, 'od:OD!13')).toContainText('가짜 메모.txt');
    await expect(root(page).locator('[data-fx-wait]:not([hidden])')).toHaveCount(0);
    await note.getByRole('button', { name: '다시' }).click();
    await expect(row(page, 'od:OD!13')).toContainText('가짜 메모 고침.txt');
    await expect(note).toHaveCount(0);
    expect(errors.filter(e => !/500/.test(e))).toEqual([]);
  });
}

test('1280: 처음 여는 폴더(기억 없음)는 지금처럼 자리 잡힌 빈 줄을 보인다', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await start(page, 1280);
  const gate = await holdList(page);
  await openFiles(page, 1280);
  await expect(row(page, 'od:OD!1')).toBeVisible();
  gate.hold();
  await root(page).locator('[data-fx-tree] [data-fx-go="od"][data-fx-id="OD!2"]').first().click({ button: 'right' });
  await page.locator('#rowMenu').getByRole('button', { name: '이 폴더로 들어가기' }).click();
  await expect.poll(() => gate.waiting()).toBeGreaterThan(0);
  await expect(root(page).locator('[data-fx-list] [data-wait]').first()).toBeVisible();
  gate.open();
  await expect(root(page).locator('[data-fx-list] [data-wait]')).toHaveCount(0);
  await expect(root(page).locator('[data-fx-list] [data-fx-stale]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// 공용 부품(dom-patch.mjs): 같은 HTML 줄은 같은 노드, 바뀐 줄은 같은 자리 노드를 고쳐 쓰고, 결과 모양은 통째 그리기와 같다.
test('공용 부품: 같은 줄은 그대로, 더하기·빼기·고치기만 — 결과는 통째 그리기와 같은 HTML', async ({ page }) => {
  await page.goto('http://127.0.0.1:8123/404.html');
  const out = await page.evaluate(async () => {
    const { patchHtml } = await import('/app/dom-patch.mjs');
    const box = document.createElement('div');
    const rows = list => `<div class="rows" role="list">${list.map(([k, t]) => `<p data-k="${k}">${t}</p>`).join('')}</div>`;
    patchHtml(box, '<h3>머리</h3>' + rows([['a', 'A'], ['b', 'B'], ['c', 'C'], ['d', 'D']]));
    const before = Object.fromEntries([...box.querySelectorAll('[data-k]')].map(n => [n.dataset.k, n]));
    const head = box.firstChild, wrap = box.querySelector('.rows');
    const next = '<h3>머리</h3>' + rows([['n', 'N'], ['a', 'A'], ['c', 'C 고침'], ['d', 'D'], ['e', 'E']]);
    patchHtml(box, next);
    const now = Object.fromEntries([...box.querySelectorAll('[data-k]')].map(n => [n.dataset.k, n]));
    const ref = document.createElement('div'); ref.innerHTML = next;
    return {
      same: box.innerHTML === ref.innerHTML,
      head: box.firstChild === head, wrap: box.querySelector('.rows') === wrap,
      a: now.a === before.a, c: now.c === before.c, d: now.d === before.d, gone: !before.b.isConnected,
    };
  });
  expect(out).toEqual({ same: true, head: true, wrap: true, a: true, c: true, d: true, gone: true });
});
