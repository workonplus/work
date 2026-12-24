import { test, expect } from '@playwright/test';
import { start, openFiles, treeGo, enterRow } from './helpers/files-server.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// 드라이브 이어 받기(app/files-paged.mjs, DB 20261223200000): 1만 개 넘는 폴더도 전체 개수는 처음부터 맞고, 줄은 보이는 만큼만 받는다.
// 받은 것이 일부일 때 '전부'로 여기는 곳(모두 선택·폴더째 보내기·같은 이름)이 없는지도 함께 본다. 이름·내용은 모두 가짜.
const root = page => page.locator('#filesRoot');
const row = (page, key) => root(page).locator(`[data-fx-list] [data-fx-row="${key}"]`);
const more = page => root(page).locator('[data-fx-list] [data-fx-pmore="od:OD!2"]');
const fold = page => root(page).locator('[data-fx-list] [data-fx-photos="od:OD!2"]');
const bar = page => root(page).locator('[data-fx-bar]');
const edgeCalls = (server, action) => server.calls.filter(c => c.what === 'edge' && c.action === action);
const it = o => ({ source: 'od', parent_id: 'OD!2', is_folder: false, mime: 'x/y', size_bytes: 1000, modified_at: '2026-10-01T01:00:00Z', hash: null, trashed: false, starred: false, library_doc_id: null, ...o });
const photo = i => it({ item_id: 'OD!P' + i, name: `가짜 사진 ${i}.jpg`, mime: 'image/jpeg', size_bytes: 1000 + (i * 7919) % 90001 });
const doc = i => it({ item_id: 'OD!D' + i, name: `가짜 문서 ${i}.pdf`, mime: 'application/pdf', size_bytes: 1000 + (i * 7919) % 90001 });
const sub = i => it({ item_id: 'OD!S' + i, name: `가짜 하위 ${i}`, is_folder: true, mime: null, size_bytes: null });
const many = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));
const sum = log => log.reduce((n, x) => n + x.bytes, 0);
async function begin(page, width, { photos = 0, docs = 0, folders = 0 } = {}) {
  const { errors, server } = await start(page, width);
  server.items.push(...many(folders, sub), ...many(docs, doc), ...many(photos, photo));
  await installViewPrefsServer(page);
  await page.reload();
  await openFiles(page, width);
  await treeGo(page, 'od', '');
  return { errors, server };
}
const into = async page => { await enterRow(page, row(page, 'od:OD!2').first()); await expect(root(page).locator(':is(.fx-crumb-now, .ft-focus-name)').first()).toHaveText('가짜 사진함'); };
// 화면에 그려진 줄 열쇠(목록 칸, 위에서부터).
const keys = page => root(page).locator('[data-fx-list]').first().evaluate(el => [...el.querySelectorAll('[data-fx-row]')].map(b => b.dataset.fxRow));
// 이어 받기 줄이 없어질 때까지 내려간다(사람이 굴리는 것처럼 그 줄이 보이게 하고 다음 쪽을 기다린다).
async function toEnd(page, rest = more(page), turns = 80) {
  // 줄이 있는지와 글자를 한 번에 본다(사이에 없어져도 기다리지 않게).
  const read = () => rest.evaluateAll(els => { els[0]?.scrollIntoView({ block: 'end' }); return els[0]?.textContent || ''; });
  for (let i = 0; i < turns; i++) {
    const was = await read();
    if (!was) return;
    await expect.poll(read, { timeout: 20000 }).not.toBe(was);
  }
}

for (const width of [1280, 700, 412]) {
  test(`${width}: 12,000개 폴더 — 전체 개수가 처음부터 맞고, 첫 쪽만 받고, 끝까지 내려가면 빠짐·겹침 없이 모두 보인다`, async ({ page }) => {
    test.setTimeout(240000);
    const { errors, server } = await begin(page, width, { photos: 10499, docs: 1450, folders: 50 });
    server.pageLog.length = 0;
    await into(page);
    // 원래 있던 가짜 현장.jpg까지 사진 10,500장. 사진은 접혀 있어 줄은 폴더 + 문서 앞부분만.
    await expect(fold(page)).toHaveText(/사진 10,?500$/);
    expect(server.pageLog.filter(x => x.parent === 'OD!2').reduce((n, x) => n + x.rows, 0), '연 뒤 받은 줄').toBeLessThanOrEqual(750);
    expect(sum(server.pageLog), '연 뒤 받은 양').toBeLessThan(200000);
    expect(server.calls.filter(c => c.what === 'app_cloud_list'), '통째 읽기 없음').toEqual([]);
    await toEnd(page);
    let all = await keys(page);
    expect([all.length, new Set(all).size]).toEqual([1500, 1500]);
    expect(all.slice(50), '문서는 숫자 차례').toEqual(many(1450, i => 'od:OD!D' + i));
    expect(server.pageLog.some(x => x.offset >= 1500), '접어 둔 사진은 이어 받지 않는다').toBe(false);
    await fold(page).click();
    // 사진은 다 내려가면 시험이 너무 길어(그림 1만 칸) 세 쪽만: 받은 만큼만 붙고, 새로 붙은 칸의 작은 그림도 불러온다.
    await toEnd(page, more(page), 3);
    all = await keys(page);
    expect(all.length).toBe(new Set(all).size); expect(all.length).toBeGreaterThanOrEqual(3000); expect(all.length).toBeLessThan(5000);
    await expect.poll(() => row(page, all[2500]).evaluate(el => { el.scrollIntoView({ block: 'center' }); return el.querySelector('[data-fx-thumb]')?.childElementCount || 0; }), { timeout: 20000 }).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}

test('1280: 다시 열면 바뀐 게 없을 때 줄을 받지 않고, 바뀐 줄만 받는다', async ({ page }) => {
  test.setTimeout(120000);
  const { errors, server } = await begin(page, 1280, { photos: 6000, docs: 300 });
  await into(page);
  await expect(more(page)).toHaveCount(0, { timeout: 10000 }).catch(() => {});
  await toEnd(page);
  await treeGo(page, 'od', '');
  server.pageLog.length = 0;
  await into(page);
  await expect(fold(page)).toHaveText(/사진 6,?001$/);
  await expect.poll(() => server.pageLog.filter(x => x.parent === 'OD!2').length).toBeGreaterThan(0);
  expect(server.pageLog.find(x => x.parent === 'OD!2')).toMatchObject({ same: true, rows: 0 });
  expect(server.pageLog.find(x => x.parent === 'OD!2').bytes).toBeLessThan(300);
  await treeGo(page, 'od', '');
  server.items.find(x => x.item_id === 'OD!D3').name = '가짜 문서 3 고침.pdf';
  server.items.splice(server.items.findIndex(x => x.item_id === 'OD!D5'), 1);
  server.pageLog.length = 0;
  await into(page);
  await expect(row(page, 'od:OD!D3')).toContainText('가짜 문서 3 고침.pdf');
  await expect(row(page, 'od:OD!D5')).toHaveCount(0);
  expect(server.pageLog.filter(x => x.parent === 'OD!2')[0].rows, '받은 줄 = 바뀐 줄 + 자리를 채운 줄').toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

test('1280: 정렬은 안 받은 쪽까지 맞다(크기 큰 순 — 첫 줄이 폴더 전체에서 가장 큰 파일)', async ({ page }) => {
  test.setTimeout(120000);
  const { errors, server } = await begin(page, 1280, { docs: 3000 });
  await into(page);
  const head = root(page).locator('[data-fx-list] [data-head-sort="size"]').first();
  await head.click();
  const want = dir => server.items.filter(x => x.item_id.startsWith('OD!D')).sort((a, b) => dir * (a.size_bytes - b.size_bytes) || Number(a.item_id.slice(4)) - Number(b.item_id.slice(4))).slice(0, 5).map(x => 'od:' + x.item_id);
  await expect.poll(async () => (await keys(page)).slice(0, 5)).toEqual(want(1));
  await head.click();
  await expect.poll(async () => (await keys(page)).slice(0, 5)).toEqual(want(-1));
  await toEnd(page);
  const all = (await keys(page)).filter(k => k.startsWith('od:OD!D'));
  expect(new Set(all).size).toBe(3000);
  expect(errors).toEqual([]);
});

test('1280: 큰 폴더에 올린 파일은 바로 보이고 개수가 늘며, 폴더를 다시 통째로 받지 않는다. 안 받은 뒤쪽의 같은 이름도 묻는다', async ({ page }) => {
  test.setTimeout(120000);
  const { errors, server } = await begin(page, 1280, { docs: 3000 });
  await into(page);
  await expect(row(page, 'od:OD!D1')).toBeVisible();
  const drop = async name => {
    const pane = root(page).locator('[data-fx-pane-i="0"]');
    const dt = await page.evaluateHandle(n => { const d = new DataTransfer(); d.items.add(new File(['0123456789'], n, { type: 'text/plain' })); return d; }, name);
    for (const e of ['dragenter', 'dragover', 'drop']) await pane.dispatchEvent(e, { dataTransfer: dt });
  };
  await drop('가짜 문서 2950.PDF');
  const ask = root(page).locator('[data-fx-askbox] .fx-ask');
  await expect(ask).toContainText('같은 이름이 있어요');
  await ask.getByRole('button', { name: '건너뛰기' }).click();
  expect(server.jobs).toEqual([]);
  server.pageLog.length = 0;
  await drop('힣 끝 이름.txt');
  await expect.poll(() => server.jobs.filter(j => j.status === 'done').length, { timeout: 15000 }).toBe(1);
  await expect(row(page, 'od:OD!U01')).toHaveCount(1);
  await expect(more(page)).toHaveText(/개 더 보기/);
  expect(server.pageLog.filter(x => !x.names).reduce((n, x) => n + x.rows, 0), '올린 뒤 다시 받은 줄').toBeLessThanOrEqual(500);
  await toEnd(page);
  const all = await keys(page);
  expect([all.length, new Set(all).size]).toEqual([3002 - 1, 3001]);
  expect(errors).toEqual([]);
});

test('1280: Ctrl+A는 폴더 전부 — 안 받은 줄까지 받아 고르고, 접어 둔 사진이 빠진 것을 알린다. 끝까지 못 받으면 고르지 않는다', async ({ page }) => {
  test.setTimeout(120000);
  // 알림은 잠깐 떴다 사라지므로 뜬 글을 모아 두고 본다.
  await page.addInitScript(() => { window.__noticeTexts = []; new MutationObserver(list => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) for (const t of [n, ...n.querySelectorAll('.kptu-notice-text')]) if (t.matches('.kptu-notice-text')) window.__noticeTexts.push(t.textContent); }).observe(document, { childList: true, subtree: true }); });
  const { errors, server } = await begin(page, 1280, { docs: 2500, photos: 400 });
  await into(page);
  await expect(row(page, 'od:OD!D1')).toBeVisible();
  let fail = true;
  await page.route('**/rest/v1/rpc/app_cloud_list_page', route => (fail && (route.request().postDataJSON().p_offset || 0) >= 200 ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }) : route.fallback()));
  await row(page, 'od:OD!D1').focus();
  await page.keyboard.press('Control+a');
  await expect(page.getByText('목록을 끝까지 받지 못해 선택하지 않았어요').first()).toBeVisible({ timeout: 15000 });
  await expect(bar(page)).toBeHidden();
  fail = false;
  await expect(row(page, 'od:OD!D1')).toBeVisible();
  await row(page, 'od:OD!D1').focus();
  await expect(row(page, 'od:OD!D1')).toBeFocused();
  await page.keyboard.press('Control+a');
  await expect(bar(page).locator('.fx-bar-t')).toHaveText(/^2,?500개/, { timeout: 20000 });
  await expect.poll(() => page.evaluate(() => window.__noticeTexts.join('|')), { timeout: 10000 }).toContain('2,500개 선택 · 접어 둔 사진 401장은 빠졌어요');
  expect(errors.filter(e => !/500/.test(e))).toEqual([]);
});

test('1280: 폴더째 옮기기는 안 받은 줄까지 모두 보내고, 목록을 끝까지 못 읽으면 하나도 보내지 않는다', async ({ page }) => {
  test.setTimeout(150000);
  const { errors, server } = await begin(page, 1280, { docs: 2600, photos: 2600 });
  server.jobsHold = true;
  let fail = true;
  await page.route('**/rest/v1/rpc/app_cloud_list_page', route => { const b = route.request().postDataJSON(); return fail && b.p_parent_id === 'OD!2' && b.p_offset >= 2000 ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }) : route.fallback(); });
  const send = async () => {
    await row(page, 'od:OD!2').click({ modifiers: ['Control'] });
    await bar(page).locator('[data-fx-cut]').click();
    const sheet = root(page).locator('[data-fx-dest]');
    await sheet.locator('[data-fx-dest-pick="gd:"]').first().click();
    await sheet.locator('[data-fx-dest-go]').click();
  };
  await send();
  await expect(page.locator('.kptu-notice-text').filter({ hasText: '가짜 사진함' }).first()).toBeVisible({ timeout: 15000 });
  expect(edgeCalls(server, 'mkdir')).toEqual([]); expect(edgeCalls(server, 'job_add')).toEqual([]);
  fail = false;
  await send();
  const sent = () => edgeCalls(server, 'job_add').flatMap(c => c.body.items.map(x => x.id));
  await expect.poll(() => sent().length, { timeout: 60000 }).toBe(5201);
  expect(new Set(sent()).size).toBe(5201);
  expect(errors.filter(e => !/500/.test(e))).toEqual([]);
});

test('412: 폰 나무에서 펼친 큰 폴더도 [사진 n]은 전체 수, 내려가면 이어 받는다', async ({ page }) => {
  test.setTimeout(120000);
  const { errors, server } = await start(page, 412);
  server.items.push(...many(3000, photo));
  await installViewPrefsServer(page);
  await page.reload();
  await openFiles(page, 412);
  const tree = root(page).locator('[data-fx-tree]');
  await tree.locator('[data-fx-tog="od:OD!2"]').click();
  const chip = tree.locator('[data-fx-photos="od:OD!2"]');
  await expect(chip).toHaveText(/사진 3,?001$/);
  await chip.click();
  await expect(tree.locator('[data-photo-tile]').first()).toBeVisible();
  const rest = tree.locator('[data-fx-pmore="od:OD!2"]');
  await toEnd(page, rest);
  await expect(tree.locator('[data-photo-tile]')).toHaveCount(3001);
  expect(errors).toEqual([]);
});

test('412: 폰 나무 아래쪽에 다른 큰 폴더의 사진이 펼쳐져 있어도, 위 폴더에 이어 붙은 사진에 작은 그림이 모두 뜬다', async ({ page }) => {
  test.setTimeout(150000);
  const { errors, server } = await start(page, 412);
  const below = i => ({ ...photo(i), item_id: 'OD!Q' + i, parent_id: 'OD!9' });
  server.items.push(...many(1200, photo), it({ item_id: 'OD!9', parent_id: null, name: '힣 가짜 아래 사진함', is_folder: true, mime: null, size_bytes: null }), ...many(1700, below));
  await installViewPrefsServer(page);
  await page.reload();
  await openFiles(page, 412);
  const tree = root(page).locator('[data-fx-tree]');
  const unfold = async key => { await tree.locator(`[data-fx-tog="${key}"]`).click(); await tree.locator(`[data-fx-photos="${key}"]`).click(); };
  await unfold('od:OD!9');
  await toEnd(page, tree.locator('[data-fx-pmore="od:OD!9"]'));
  await unfold('od:OD!2');
  await toEnd(page, tree.locator('[data-fx-pmore="od:OD!2"]'));
  // 이어 붙은 칸 가운데(전에는 여기가 빈 칸으로 남았다)로 내려가 보이는 칸이 모두 채워지는지.
  for (const n of [300, 500, 800]) {
    const tile = tree.locator('[data-photo-tile]').nth(n);
    await tile.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await expect.poll(() => tree.locator('[data-photo-tile]').evaluateAll(all => all.filter(el => { const r = el.getBoundingClientRect(), th = el.matches('[data-fx-thumb]') ? el : el.querySelector('[data-fx-thumb]'); return r.bottom > 80 && r.top < innerHeight - 80 && th && !th.firstElementChild; }).length), { timeout: 15000 }).toBe(0);
  }
  expect(errors).toEqual([]);
});

// 작은 그림 줄: 다른 폴더로 가면(목록을 다시 그림) 앞 폴더에서 기다리던 그림은 줄에서 빠진다. 전에는 앞 폴더의 그림을 다 받은 뒤에야 지금 폴더 차례가 왔다.
test('1280: 다른 폴더로 가면 앞 폴더에서 기다리던 작은 그림은 받지 않고, 지금 폴더 것부터 받는다', async ({ page }) => {
  test.setTimeout(120000);
  const { errors, server } = await start(page, 1280);
  const other = i => ({ ...photo(i), item_id: 'OD!Q' + i, parent_id: 'OD!9' });
  server.items.push(...many(60, photo), it({ item_id: 'OD!9', parent_id: null, name: '힣 가짜 다른 사진함', is_folder: true, mime: null, size_bytes: null }), ...many(12, other));
  await installViewPrefsServer(page);
  // 작은 그림 답을 붙잡아 둔다(동시에 넷까지만 나간다).
  const asked = []; let open = null; const gate = new Promise(done => { open = done; });
  await page.route('**/functions/v1/cloud-files', async route => {
    const body = route.request().postDataJSON();
    if (body?.action !== 'thumb') return route.fallback();
    asked.push(String(body.id)); await gate; return route.fallback();
  });
  await page.reload();
  await openFiles(page, 1280);
  await treeGo(page, 'od', '');
  await into(page);
  await fold(page).click();
  await expect(root(page).locator('[data-fx-list] [data-fx-thumb]').nth(20)).toBeAttached();
  await expect.poll(() => asked.length).toBe(4);
  await treeGo(page, 'od', 'OD!9');
  await root(page).locator('[data-fx-list] [data-fx-photos="od:OD!9"]').click();
  await expect(root(page).locator('[data-fx-list] [data-fx-row="od:OD!Q1"]')).toBeAttached();
  open();
  await expect.poll(() => asked.filter(id => id.startsWith('OD!Q')).length, { timeout: 20000 }).toBe(12);
  await page.waitForTimeout(500);
  expect(asked.filter(id => !id.startsWith('OD!Q')).length, '앞 폴더 그림은 이미 나간 넷뿐').toBeLessThanOrEqual(4);
  expect(errors).toEqual([]);
});
