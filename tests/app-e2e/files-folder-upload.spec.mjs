import { test, expect } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { start, openFiles, treeGo, enterRow } from './helpers/files-server.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// FOLDER147(2026-12-26 사용자 요청 '폴더째 올리기와 많은 파일 올리기'): [파일] 폴더째 업로드(PC 고르기)·많은 파일·이 폰 폴더째(폰 앱에 나눠 맡기기).
// 파일 이름·내용은 모두 지어낸 값이다. 흉내 서버는 운영처럼 같은 이름 폴더를 거절한다(mkdirStrict).
const root = page => page.locator('#filesRoot');
const row = (page, key) => root(page).locator(`[data-fx-row="${key}"]`);
const jobsBox = page => root(page).locator('[data-fx-jobs]');
const menu = page => page.locator('#rowMenu');
const dock = page => page.locator('#uploadDock .up-dock-text');
const edgeCalls = (server, action) => server.calls.filter(c => c.what === 'edge' && c.action === action);
const doneJobs = server => server.jobs.filter(j => j.status === 'done').length;
const SHOTS = process.env.FOLDER_UPLOAD_SHOTS || '';
const shot = async (page, name) => { if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const dirs = [];
test.afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
// 진짜 폴더 하나를 만든다(브라우저 폴더 고르기가 읽는다). files = {'하위/이름.txt': 글}
function folder(name, files, empty = []) {
  const base = mkdtempSync(join(tmpdir(), 'folder-upload-')); dirs.push(base);
  const at = join(base, name); mkdirSync(at);
  for (const d of empty) mkdirSync(join(at, d), { recursive: true });
  for (const [p, text] of Object.entries(files)) { mkdirSync(dirname(join(at, p)), { recursive: true }); writeFileSync(join(at, p), text); }
  return at;
}
const many = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${i % 3 ? `묶음 ${i % 3}/` : ''}가짜 ${String(i).padStart(4, '0')}.txt`, `글 ${i % 9}`]));

async function begin(page, width) {
  const { errors, server } = await start(page, width);
  server.mkdirStrict = true; server.upChunk = 5 * 1024 * 1024;
  await installViewPrefsServer(page);
  await page.reload();
  await openFiles(page, width);
  await treeGo(page, 'od', '');
  await enterRow(page, row(page, 'od:OD!1').first());
  return { errors, server };
}
async function pickFolder(page, path) {
  await root(page).locator('[data-fx-upload]').click();
  await expect(menu(page).locator('button')).toHaveText(['파일 업로드', '폴더째 업로드']);
  const chooser = page.waitForEvent('filechooser');
  await menu(page).getByRole('button', { name: '폴더째 업로드' }).click();
  await (await chooser).setFiles(path);
}
const pathsIn = (server, id) => { // 받을 폴더 안의 모양(폴더/…/파일)
  const out = [];
  const walk = (pid, pre) => { for (const i of server.items.filter(x => x.parent_id === pid)) { if (i.is_folder) { out.push(pre + i.name + '/'); walk(i.item_id, pre + i.name + '/'); } else out.push(pre + i.name); } };
  walk(id, '');
  return out.sort();
};
const beforeUnload = page => page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; });

test('PC 1280: 폴더 줄 우클릭 [업로드…] ▸ [폴더째 업로드] → 그 폴더 안에 같은 모양으로(메뉴 줄은 늘지 않는다)', async ({ page }) => {
  const { errors, server } = await begin(page, 1280);
  await treeGo(page, 'od', '');
  const at = folder('가짜 줄 자료', { '안내.txt': '맨 위', '1/둘.txt': '둘' });
  const target = row(page, 'od:OD!1').first();
  await target.click({ button: 'right', position: { x: 12, y: 8 } });
  await expect(menu(page).getByRole('button', { name: '폴더째 업로드' })).toHaveCount(0);
  await menu(page).getByRole('button', { name: '업로드…', exact: true }).click();
  await expect(menu(page).locator('button')).toHaveText(['파일 업로드', '폴더째 업로드']);
  const [rowBox, menuBox] = [await target.boundingBox(), await menu(page).boundingBox()];
  expect(menuBox.x - rowBox.x, '작은 메뉴는 우클릭한 자리에 열린다').toBeLessThan(120);
  await shot(page, 'pc-row-upload-menu-1280');
  const chooser = page.waitForEvent('filechooser');
  await menu(page).getByRole('button', { name: '폴더째 업로드' }).click();
  await (await chooser).setFiles(at);
  await expect.poll(() => doneJobs(server), { timeout: 30000 }).toBe(2);
  expect(pathsIn(server, 'OD!1').filter(p => p.startsWith('가짜 줄 자료'))).toEqual(['가짜 줄 자료/', '가짜 줄 자료/1/', '가짜 줄 자료/1/둘.txt', '가짜 줄 자료/안내.txt'].sort());
  expect(errors).toEqual([]);
});

test('PC 1280: [업로드] ▸ [폴더째 업로드] → 깊은 하위 폴더·같은 이름·0바이트까지 같은 모양으로 · 닫으려 하면 올리는 중에만 묻는다', async ({ page }) => {
  test.setTimeout(120000);
  const { errors, server } = await begin(page, 1280);
  const at = folder('가짜 자료함', { '안내.txt': '맨 위', '1/안내.txt': '하나', '1/2/3/4/깊은 글.txt': '깊다', '빈 글.txt': '', '1/둘.txt': '둘' }, ['빈 폴더']);
  await root(page).locator('[data-fx-upload]').click();
  await expect(menu(page)).toBeVisible();
  await shot(page, 'pc-upload-menu-1280');
  await page.keyboard.press('Escape');
  expect(await beforeUnload(page), '올리지 않을 때는 묻지 않는다').toBe(false);
  server.slotHold = true;
  await pickFolder(page, at);
  await expect.poll(() => server.puts.length, { timeout: 20000 }).toBe(1);
  expect(await beforeUnload(page), '올리는 중에는 브라우저가 묻는다').toBe(true);
  await shot(page, 'pc-folder-sending-1280');
  server.slotHold = false;
  await expect.poll(() => doneJobs(server), { timeout: 30000 }).toBe(5);
  expect(pathsIn(server, 'OD!1').filter(p => p.startsWith('가짜 자료함'))).toEqual(['가짜 자료함/', '가짜 자료함/1/', '가짜 자료함/1/2/', '가짜 자료함/1/2/3/', '가짜 자료함/1/2/3/4/', '가짜 자료함/1/2/3/4/깊은 글.txt',
    '가짜 자료함/1/둘.txt', '가짜 자료함/1/안내.txt', '가짜 자료함/빈 글.txt', '가짜 자료함/안내.txt'].sort());
  await expect(dock(page)).toHaveText('5개 보냄');
  expect(await beforeUnload(page)).toBe(false);
  // 같은 폴더를 또 고르면 두 벌을 만들지 않고 먼저 묻는다.
  await pickFolder(page, at);
  await expect(root(page).locator('[data-fx-askbox] .fx-ask')).toContainText('가짜 자료함 — 같은 이름이 있어요');
  await root(page).locator('[data-fx-askbox] .fx-ask').getByRole('button', { name: '건너뛰기' }).click();
  expect(edgeCalls(server, 'mkdir')).toHaveLength(5);
  expect(errors).toEqual([]);
});

for (const n of [1, 200, 201]) {
  test(`PC 1280: 폴더째 ${n}개 — 보낼 차례에 맞춰 하나씩 열고(몰리지 않음) 모두 한 번씩 올라간다`, async ({ page }) => {
    test.setTimeout(240000);
    const { errors, server } = await begin(page, 1280);
    let ahead = 0;
    const timer = setInterval(() => { ahead = Math.max(ahead, server.jobs.filter(j => j.status === 'queued' || j.status === 'running').length); }, 5);
    await pickFolder(page, folder('가짜 많은 것', many(n)));
    if (n > 1) {
      const strip = root(page).locator('[data-fx-xfer]');
      await expect(strip).toContainText(new RegExp(`\\d+/${n} 보내는 중`), { timeout: 20000 });
      if (n === 201) await shot(page, 'pc-201-strip-1280');
    }
    await expect.poll(() => doneJobs(server), { timeout: 200000 }).toBe(n);
    clearInterval(timer);
    expect(ahead, '서버에 열어 둔 줄은 보내는 것 하나 + 다음 하나까지').toBeLessThanOrEqual(2);
    const names = edgeCalls(server, 'upload_open').map(c => c.body.name);
    expect(names).toHaveLength(n); expect(new Set(names).size).toBe(n);
    await expect(dock(page)).toHaveText(`${n}개 보냄`);
    expect(errors).toEqual([]);
  });
}

test('PC 1280: 2,500개 폴더 — 자르거나 막지 않고 첫 파일이 바로 올라가며 화면이 멈칫하지 않는다 · [모두 멈춤]은 줄 선 것까지', async ({ page }) => {
  test.setTimeout(300000);
  const { errors, server } = await begin(page, 1280);
  await page.evaluate(() => { window.__lag = 0; let t = performance.now(); setInterval(() => { const now = performance.now(); window.__lag = Math.max(window.__lag, now - t - 50); t = now; }, 50); });
  await pickFolder(page, folder('가짜 아주 많은 것', many(2500)));
  await expect.poll(() => doneJobs(server), { timeout: 60000 }).toBeGreaterThan(30);
  await expect(root(page).locator('[data-fx-xfer]')).toContainText(/\d+\/2500 보내는 중/);
  expect(edgeCalls(server, 'upload_open').length - doneJobs(server), '한꺼번에 열지 않는다').toBeLessThanOrEqual(3);
  expect(await page.evaluate(() => window.__lag), '화면이 멈칫한 가장 긴 시간(ms)').toBeLessThan(1500);
  await root(page).locator('[data-fx-jobs-open]').click();
  await expect(jobsBox(page)).toContainText(/차례를 기다리는 파일이 2\d{3}개 더 있어요/);
  await shot(page, 'pc-2500-list-1280');
  await jobsBox(page).getByRole('button', { name: '모두 멈춤' }).click();
  await page.waitForTimeout(500);
  const opened = edgeCalls(server, 'upload_open').length;
  await page.waitForTimeout(800);
  expect(edgeCalls(server, 'upload_open').length, '멈춘 뒤 더 열지 않는다').toBe(opened);
  expect(await beforeUnload(page)).toBe(false);
  expect(errors).toEqual([]);
});

test('PC 1280: 낱개 파일 201개 고르기도 자르지 않는다', async ({ page }) => {
  test.setTimeout(240000);
  const { errors, server } = await begin(page, 1280);
  await root(page).locator('[data-fx-upload]').click();
  const chooser = page.waitForEvent('filechooser');
  await menu(page).getByRole('button', { name: '파일 업로드' }).click();
  await (await chooser).setFiles(Array.from({ length: 201 }, (_, i) => ({ name: `가짜 낱개 ${i}.txt`, mimeType: 'text/plain', buffer: Buffer.from('글') })));
  await expect.poll(() => doneJobs(server), { timeout: 200000 }).toBe(201);
  await expect(page.locator('body')).not.toContainText('200개까지');
  expect(errors).toEqual([]);
});

test('PC 1280: 못 올린 것은 이름·까닭으로 모이고 [다시]는 그것만 · 잠깐 끊김은 저절로 이어 감(줄·폴더가 두 벌 되지 않음)', async ({ page }) => {
  test.setTimeout(180000);
  const { errors, server } = await begin(page, 1280);
  server.openFail = b => b.name === '가짜 막힌 글.txt';   // 계속 거절되는 파일 하나
  server.mkdirLose = 1; server.openLose = '가 빈 글.txt'; // 폴더 만들기·0바이트 만들기의 답이 한 번씩 끊긴다(서버는 했다)
  await pickFolder(page, folder('가짜 흔들림', { '가 빈 글.txt': '', '가짜 막힌 글.txt': '막힘', '나 빈 글.txt': '', '다 글.txt': '셋', '라 글.txt': '넷', '마 빈 글.txt': '' }));
  await expect(dock(page)).toHaveText('5개 보냄 · 1개 못 보냄', { timeout: 60000 });
  expect(server.openFailed, '있는 규칙대로 두 번 더 해 본 뒤').toBe(3);
  expect(server.items.filter(i => i.is_folder && i.name === '가짜 흔들림')).toHaveLength(1);
  expect(server.items.filter(i => i.name.startsWith('가 빈 글')).map(i => i.name)).toEqual(['가 빈 글.txt']);
  await page.locator('#uploadDock').getByRole('button', { name: '전송 목록' }).click();
  const lost = jobsBox(page).locator('.fx-job-failed');
  await expect(lost).toHaveCount(1);
  await expect(lost).toContainText('가짜 막힌 글.txt');
  await expect(lost).toContainText('연결이 끊겼어요');
  await shot(page, 'pc-failed-list-1280');
  server.openFail = null;
  const before = edgeCalls(server, 'upload_open').length;
  await lost.getByRole('button', { name: '다시' }).click();
  await expect.poll(() => doneJobs(server), { timeout: 20000 }).toBe(6);
  expect(edgeCalls(server, 'upload_open').slice(before).map(c => c.body.name)).toEqual(['가짜 막힌 글.txt']);
  await expect(lost).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('PC 1280: 여는 요청이 서버에 닿기 전에 끊겨도, 같은 이름·크기의 다른 올리기 줄(끝남·보내는 중)을 이번 것으로 잇지 않고 다시 열어 올린다', async ({ page }) => {
  test.setTimeout(120000);
  const { errors, server } = await begin(page, 1280);
  // 다른 탭(또는 새로 고침 전)이 같은 폴더에 같은 이름·크기로 올린 줄 둘.
  const other = (n, status) => ({ id: `c0000000-0000-4000-8000-00000000000${n}`, kind: 'copy', origin: 'device', src_source: 'dev', src_id: null, dest_source: 'od', dest_parent: 'OD!1', name: '가짜 겹침.txt', result_name: '가짜 겹침.txt', same_name: null,
    is_folder: false, size_bytes: 3, big: false, status, sent_bytes: status === 'done' ? 3 : 0, result_item_id: null, kept_original: false, error_code: null, created_at: '2026-10-06T00:59:30Z', finished_at: null });
  server.jobs.push(other(1, 'done'), other(2, 'queued'));
  let cut = 1;
  await page.route('**/functions/v1/cloud-files', route => (cut && route.request().postDataJSON?.()?.action === 'upload_open' ? (cut--, route.abort('connectionreset')) : route.fallback()));
  await root(page).locator('[data-fx-upload]').click();
  const chooser = page.waitForEvent('filechooser');
  await menu(page).getByRole('button', { name: '파일 업로드' }).click();
  await (await chooser).setFiles([{ name: '가짜 겹침.txt', mimeType: 'text/plain', buffer: Buffer.from('abc') }]);
  await expect(dock(page)).toHaveText('1개 보냄', { timeout: 30000 });
  expect(cut).toBe(0);
  expect(edgeCalls(server, 'upload_open'), '서버에 닿은 여는 요청').toHaveLength(1);
  expect(server.puts, '조각을 실제로 보냈다').toHaveLength(1);
  expect(server.items.filter(i => i.name === '가짜 겹침.txt')).toHaveLength(1);
  expect(edgeCalls(server, 'upload_resume').some(c => c.body.id.startsWith('c0000000')), '남의 줄을 잇지 않는다').toBe(false);
  expect(errors.filter(e => !/ERR_CONNECTION_RESET|Failed to load/.test(e))).toEqual([]);
});

test('PC 1280: 클라우드가 계속 거절하면 남은 것을 두드리지 않고 모두 [다시]로 남긴다', async ({ page }) => {
  test.setTimeout(180000);
  const { errors, server } = await begin(page, 1280);
  server.openFail = () => true;
  await pickFolder(page, folder('가짜 막힘', many(40)));
  await expect(dock(page)).toHaveText('40개 못 보냄', { timeout: 90000 });
  expect(server.openFailed).toBeLessThan(20);
  server.openFail = null;
  await page.locator('#uploadDock').getByRole('button', { name: '전송 목록' }).click();
  await jobsBox(page).getByRole('button', { name: '못 올린 40개 다시' }).click();
  await expect.poll(() => doneJobs(server), { timeout: 90000 }).toBe(40);
  expect(errors).toEqual([]);
});

test('PC 1280: 인터넷이 끊기면 기다렸다가 돌아오면 이어 올린다(실패로 만들지 않음)', async ({ page, context }) => {
  test.setTimeout(180000);
  const { errors, server } = await begin(page, 1280);
  server.slotHold = true;
  await pickFolder(page, folder('가짜 끊김', many(12)));
  await expect.poll(() => server.puts.length, { timeout: 20000 }).toBe(1);
  await context.setOffline(true);
  server.slotHold = false;
  await page.waitForTimeout(4000);
  await context.setOffline(false);
  await expect.poll(() => doneJobs(server), { timeout: 60000 }).toBe(12);
  await expect(dock(page)).toHaveText('12개 보냄');
  expect(new Set(server.items.filter(i => i.name.startsWith('가짜 00')).map(i => i.name)).size).toBe(12);
  expect(errors.filter(e => !/ERR_INTERNET_DISCONNECTED|Failed to load/.test(e))).toEqual([]);
});

// ---------- 이 폰(폰 앱) ----------
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.66';
const KEY = 'abcdefghijklmnopqrstuvwxyzABCDEF';
// 흉내 폰 앱: 맡은 묶음은 Node에 남는다(화면을 다시 열어도 — 앱을 닫았다 연 것과 같다). 규칙은 BackPut.kt와 같다(moved는 끝난 옮기기 묶음만).
async function phoneApp(page, server, n) {
  const name = i => `가짜 폰 ${String(i).padStart(4, '0')}.txt`;
  const st = { jobs: [], sent: [], trashed: [], seq: 0,
    fs: { '': [{ p: 'Album', n: 'Album', d: true, s: 0, m: Date.parse('2026-10-05T00:00:00Z') }], Album: Array.from({ length: n }, (_, i) => ({ p: `Album/${name(i)}`, n: name(i), d: false, s: 10, m: Date.parse('2026-10-05T00:00:00Z'), t: 'text/plain' })) } };
  const view = j => ({ id: j.id, mode: j.mode, whole: j.whole, total: j.items.length, done: j.done, failed: j.failed, left: j.items.length - j.done - j.failed, state: j.state, reason: '', first: j.failed ? 'changed' : '',
    sent: j.done * 10, size: j.items.length * 10, sids: [], dirs: ['Album'], moved: j.mode === 'move' && j.state === 'done' && !(j.whole && j.failed) ? j.items.filter(x => !j.bad.includes(x.path)).map(x => x.path) : [] });
  await page.exposeFunction('__app', text => {
    if (text === 'pfiles:hello') return `pfiles:state:${JSON.stringify({ v: 2, write: true, can: true, all: true, key: KEY })}`;
    if (text === 'up:hello') return `up:state:${JSON.stringify({ v: 2, on: true, login: true, kinds: ['put'], jobs: [], downs: [], puts: st.jobs.slice(0, 20).map(view) })}`;
    if (text.startsWith('up:put:')) {
      const o = JSON.parse(text.slice(7)), j = { id: `gajja-put-batch-${String(++st.seq).padStart(4, '0')}`, ...o, done: 0, failed: 0, bad: [], state: 'run' };
      st.sent.push({ mode: o.mode, whole: o.whole, n: o.items.length, paths: o.items.map(x => x.path), to: [...new Set(o.items.map(x => x.to))] });
      st.jobs.unshift(j);
      return `up:ack:${JSON.stringify({ ok: true, step: 'put', id: j.id })}`;
    }
    if (text.startsWith('up:pseen:')) { st.jobs = st.jobs.filter(j => j.id !== text.slice(9)); return ''; }
    if (text.startsWith('pfiles:op:')) {
      const o = JSON.parse(text.slice(10));
      if (o.op === 'trash') { st.trashed.push(...o.paths); for (const p of o.paths) st.fs.Album = st.fs.Album.filter(x => x.p !== p); }
      return `pfiles:done:${JSON.stringify({ ok: true, op: o.op, count: o.paths?.length || 0 })}`;
    }
    return '';
  });
  await page.addInitScript(() => {
    const on = [];
    window.__say = data => on.forEach(fn => fn({ data }));
    window.KPTUAppShell = { postMessage(m) { window.__app(String(m)).then(r => { if (r) window.__say(r); }); }, addEventListener(t, fn) { if (t === 'message') on.push(fn); } };
  });
  await page.route('**/__phone/**', r => {
    const dir = new URL(r.request().url()).searchParams.get('dir') || '';
    return r.fulfill(dir in st.fs ? { json: { dir, items: st.fs[dir], more: false } } : { status: 404, json: { error: 'not_found' } });
  });
  // 묶음 하나가 클라우드까지 끝남(bad = 못 올린 파일 수 — 앞에서부터).
  st.end = async (j, bad = 0, tell = true) => {
    j.bad = j.items.slice(0, bad).map(x => x.path); j.failed = bad; j.done = j.items.length - bad; j.state = 'done';
    for (const x of j.items.slice(bad)) server.items.push({ source: x.source, item_id: `od${server.items.length}`, parent_id: x.to || null, name: x.path.split('/').pop(), is_folder: false, size_bytes: x.size, modified_at: '2026-10-06T01:00:00Z', trashed: false, starred: false, mime: 'text/plain', hash: null, library_doc_id: null });
    if (tell) await page.evaluate(d => window.__say(d), `up:pjob:${JSON.stringify(view(j))}`);
  };
  st.next = () => st.jobs.filter(j => j.state === 'run').at(-1);
  return st;
}
async function beginPhone(page, width, n) {
  const { errors, server } = await start(page, width);
  server.mkdirStrict = true;
  const st = await phoneApp(page, server, n);
  await installViewPrefsServer(page);
  await page.reload();
  await openFiles(page, width);
  await expect(page.locator('[data-fx-srcs] [data-fx-src="ph"]')).toHaveAttribute('aria-pressed', 'true');
  return { errors, server, st };
}
async function sendFolder(page, what) {
  const sheet = root(page).locator('[data-fx-dest]');
  // 폰 한 칸 나무는 줄 ⋯, 폴드 펼침(왼쪽 나무 | 목록)은 그 줄 메뉴를 우클릭 자리로 연다(treeGo와 같은 길).
  const fold = root(page).locator('[data-fx-tree] [data-fx-fold="ph:Album"]');
  await expect(fold).toBeVisible();
  if ((page.viewportSize()?.width || 0) >= 761) await fold.locator('.ft-main').click({ button: 'right' }); else await fold.locator('[data-fx-tmenu]').click();
  await menu(page).getByRole('button', { name: what === 'move' ? '폴더로 옮기기…' : '복사', exact: true }).click();
  await sheet.locator('[data-fx-dest-pick="od:"]').first().click();
  await sheet.locator('[data-fx-dest-go]').click();
}
for (const [width, height] of [[412, 915], [344, 882], [880, 900]]) {
  test.describe(`폰 앱 ${width}`, () => {
    test.use({ viewport: { width, height }, userAgent: ANDROID, hasTouch: true, isMobile: true });

    test('이 폰 폴더 201개 복사: 나눠 맡기고(화면 안 올리기 없음) 전송 줄·끝 알림은 하나', async ({ page }) => {
      test.setTimeout(120000);
      const { errors, server, st } = await beginPhone(page, width, 201);
      await sendFolder(page, 'copy');
      await expect.poll(() => st.sent.map(x => x.n), { timeout: 30000 }).toEqual([200, 1]);
      await expect(root(page).locator('[data-fx-xfer]')).toContainText('파일 1/201 클라우드로 올리는 중');
      await expect(root(page).locator('[data-fx-xfer]')).toContainText('앱을 나가도 이어서 해요');
      await shot(page, `phone-201-strip-${width}`);
      await st.end(st.next());
      await expect(root(page).locator('[data-fx-xfer]')).toContainText('파일 201/201');
      await expect(page.locator('#kptuNotice')).not.toContainText('올렸어요');
      await st.end(st.next());
      await expect(page.locator('#kptuNotice')).toContainText('클라우드로 파일 201개를 올렸어요');
      expect(st.sent.every(x => x.mode === 'copy' && x.whole === false && x.to.join() === 'OD!90')).toBe(true);
      expect(edgeCalls(server, 'upload_open')).toEqual([]);
      expect(st.trashed).toEqual([]);
      expect(st.jobs).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('이 폰 폴더 옮기기: 목록을 다시 읽는 사이 이미 끝나도 못 올렸다는 알림이 늦은 시작 알림에 덮이지 않는다', async ({ page }) => {
      const { errors, st } = await beginPhone(page, width, 3);
      let slow = false, held = 0;
      await page.route(/supabase\.co\//, async r => { if (slow) { held++; await new Promise(ok => setTimeout(ok, 1200)); } await r.fallback(); });
      const put = page.waitForFunction(() => !!document.querySelector('#filesRoot [data-fx-xfer]')?.textContent.includes('클라우드로 옮기는 중'));
      const watch = setInterval(() => { if (st.sent.length) slow = true; }, 5);
      try {
        await sendFolder(page, 'move');
        await expect.poll(() => st.sent.length).toBe(1);
        await put;
        await st.end(st.next(), 1);
        await expect.poll(() => held).toBeGreaterThan(0);
      } finally { clearInterval(watch); slow = false; }
      await expect(page.locator('#kptuNotice')).toContainText('클라우드로 파일 3개 중 1개를 올리지 못했어요', { timeout: 15000 });
      await page.waitForTimeout(1500);
      await expect(page.locator('#kptuNotice')).toContainText('폰 원본은 모두 그대로 두었어요');
      expect(st.trashed).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('이 폰 폴더 201개 옮기기: 두 묶음이 다 올라간 뒤에만 원본 휴지통 · 하나라도 못 올리면 원본 모두 그대로 + [다시]는 그것만', async ({ page }) => {
      test.setTimeout(120000);
      const { errors, st } = await beginPhone(page, width, 201);
      await sendFolder(page, 'move');
      await expect.poll(() => st.sent.length, { timeout: 30000 }).toBe(2);
      await expect(root(page).locator('[data-fx-xfer]')).toContainText('클라우드로 옮기는 중');
      await st.end(st.next(), 1);
      await st.end(st.next());
      await expect(page.locator('#kptuNotice')).toContainText('클라우드로 파일 201개 중 1개를 올리지 못했어요');
      await expect(page.locator('#kptuNotice')).toContainText('폰 원본은 모두 그대로 두었어요');
      await shot(page, `phone-move-kept-${width}`);
      expect(st.trashed).toEqual([]);
      await page.locator('#kptuNotice').getByRole('button', { name: '전송 목록' }).click();
      const lost = jobsBox(page).locator('.fx-job-failed');
      await expect(lost).toHaveCount(1);
      await expect(lost).toContainText('가짜 폰 0000.txt');
      await expect(lost).toContainText('그사이 폰 파일이 바뀌었어요');
      await shot(page, `phone-failed-list-${width}`);
      await lost.getByRole('button', { name: '다시' }).click();
      await expect.poll(() => st.sent.at(-1).paths).toEqual(['Album/가짜 폰 0000.txt']);
      expect(st.sent.at(-1).mode).toBe('copy');
      await st.end(st.next());
      await expect(page.locator('#kptuNotice')).toContainText('클라우드로 파일 1개를 올렸어요');
      expect(st.trashed, '원본은 끝까지 그대로').toEqual([]);
      expect(errors).toEqual([]);
    });
  });
}
test.describe('폰 앱 412 · 많은 파일', () => {
  test.use({ viewport: { width: 412, height: 915 }, userAgent: ANDROID, hasTouch: true, isMobile: true });

  test('이 폰 폴더 2,500개 옮기기: 앞 2,000개를 맡기고 끝나는 대로 이어 맡김 → 모두 올라간 뒤 원본 전부 휴지통', async ({ page }) => {
    test.setTimeout(180000);
    const { errors, st } = await beginPhone(page, 412, 2500);
    await sendFolder(page, 'move');
    await expect.poll(() => st.sent.length, { timeout: 60000 }).toBe(10);
    await expect(root(page).locator('[data-fx-xfer]')).toContainText('파일 1/2500');
    await expect(root(page).locator('[data-fx-xfer]')).toContainText('뒤 500개는 앱을 열어 두세요');
    await shot(page, 'phone-2500-strip-412');
    for (let i = 0; i < 13; i++) {
      await expect.poll(() => !!st.next()).toBe(true);
      expect(st.trashed).toEqual([]);
      await st.end(st.next());
    }
    await expect.poll(() => st.trashed.length, { timeout: 60000 }).toBe(2500);
    expect(new Set(st.sent.flatMap(x => x.paths)).size).toBe(2500);
    await expect(page.locator('#kptuNotice')).toContainText('클라우드로 파일 2500개를 옮겼어요');
    expect(errors).toEqual([]);
  });

  test('이 폰 폴더 450개 옮기기 중 앱을 닫았다 엶: 남은 묶음이 다 올라가도 원본은 하나도 치우지 않고 한 번 알린다', async ({ page }) => {
    test.setTimeout(180000);
    const { errors, st } = await beginPhone(page, 412, 450);
    await sendFolder(page, 'move');
    await expect.poll(() => st.sent.map(x => x.n), { timeout: 30000 }).toEqual([200, 200, 50]);
    await st.end(st.next());
    await page.reload();
    await openFiles(page, 412);
    // 화면이 다시 열린 뒤 남은 두 묶음이 끝난다.
    await st.end(st.next()); await st.end(st.next());
    await expect(page.locator('#kptuNotice')).toContainText('클라우드로 파일 450개를 올렸어요');
    await expect(page.locator('#kptuNotice')).toContainText('폰 원본은 모두 그대로 두었어요');
    await page.waitForTimeout(500);
    expect(st.trashed).toEqual([]);
    expect(st.jobs).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('폰·폰 앱에는 [폴더째 업로드]가 보이지 않는다', async ({ page }) => {
    const { errors } = await beginPhone(page, 412, 1);
    await root(page).locator('[data-fx-tree] [data-fx-fold="od:OD!1"] [data-fx-tmenu]').click();
    await expect(menu(page).getByRole('button', { name: '업로드', exact: true })).toBeVisible();
    await expect(menu(page).getByRole('button', { name: '폴더째 업로드' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
