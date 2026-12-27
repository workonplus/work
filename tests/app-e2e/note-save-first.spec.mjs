import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
import { edWin } from './helpers/note-editor.mjs';
// BIZ-저장먼저닫기 2차(S59-8, 요청함 11/11 07:01 '같은 종류 전수'): basket-files로 올리는 새 노트 저장 — 빠른 입력칸 [추가] · 새 노트 큰 창 [저장].
// [저장]을 누르면 글(노트)이 먼저 저장되고 입력칸·창이 바로 풀리거나 닫힌다. 고른 파일은 그 노트의 뒤 줄에서 끝까지 올라가고(화면을 옮겨도),
// 하단바 위 한 줄이 묶음 전체 진행 → '노트에 파일 n개 올렸어요'. 못 올린 것은 그 한 줄에 [다시 올리기](못 올린 것만). 글 저장이 실패하면 창을 닫지 않고 아무것도 보내지 않는다.
// 합성 데이터(가짜 이름·가짜 파일), 폰 412 · PC 1280.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
test.use({hasTouch: true});
const at = '2026-11-11T01:00:00Z';
const SHOTS = process.env.CAPTURE_DIR || '';
async function fixture(page, width, {postFails = false} = {}) {
  await page.setViewportSize({width, height: 900});
  const notes = [{id: 'n-old', workspace_id: 'w', kind: 'note', title: '예전 노트', raw_text: '본문', occurred_at: at, created_at: at, updated_at: '2026-11-11T02:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, doc: null}];
  const writes = [], uploads = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  let stamp = 10, open = null, gate = Promise.resolve(), fail = () => false;
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, method = req.method();
    const pick = row => (!q.get('kind') || 'eq.' + row.kind === q.get('kind')) && (!q.get('id') || 'eq.' + row.id === q.get('id')) && (!q.get('updated_at') || 'eq.' + row.updated_at === q.get('updated_at'));
    if (method === 'GET') { if (q.get('metadata')) return r.fulfill({json: []}); return r.fulfill({json: notes.filter(pick).map(x => structuredClone(x))}); }
    if (method === 'POST') {
      const body = req.postDataJSON(); writes.push({method, body});
      if (postFails) return r.fulfill({status: 500, json: {message: 'down'}});
      const row = {occurred_at: at, created_at: at, updated_at: `2026-11-11T04:00:${String(stamp++).padStart(2, '0')}Z`, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, doc: null, ...body, id: 'new-' + writes.length}; // 화면이 정해 보낸 id 대신 이 가짜 서버의 차례 id로 답한다(아래 시험들이 그 id로 노트를 가리킨다 — 화면은 답의 id를 쓴다)
      notes.unshift(row); return r.fulfill({status: 201, json: [row]});
    }
    if (method === 'PATCH') { const body = req.postDataJSON(); writes.push({method, query: Object.fromEntries(q), body}); const hit = notes.filter(pick); for (const row of hit) Object.assign(row, body); return r.fulfill({json: hit.map(x => structuredClone(x))}); }
    return r.fulfill({status: 500, json: {}});
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({json: []}) : r.fallback());
  await page.route(SB + '/functions/v1/note-ai-title**', r => r.fulfill({json: {ok: true}}));
  // basket-files: gate()가 열릴 때까지 잡아 두었다가, fail(이름)이면 다시 보내도 되는 거절(400), 아니면 그 노트에 붙인다(진짜 함수처럼).
  await page.route(SB + '/functions/v1/basket-files**', async r => {
    // S69-98: 노트 사진도 올린 뒤 글자 읽기(ocr-*)를 묻는다 — 이 시험은 읽기를 보지 않으므로 '못 함'으로 답한다(올리기만 센다).
    if (new URL(r.request().url()).searchParams.get('action')?.startsWith('ocr-')) return r.fulfill({status: 404, json: {ok: false}});
    const raw = r.request().postDataBuffer()?.toString('latin1') || '';
    const noteId = raw.match(/name="note_id"\r\n\r\n([^\r]+)/)?.[1], name = Buffer.from(raw.match(/filename="([^"]*)"/)?.[1] || '', 'latin1').toString('utf8'), type = raw.match(/Content-Type: ([^\r]+)/)?.[1];
    uploads.push({noteId, name});
    await gate;
    if (fail(name)) return r.fulfill({status: 400, json: {error: '첨부를 저장하지 못했어요.', code: 'bad_file'}});
    const row = notes.find(n => n.id === noteId);
    if (!row) return r.fulfill({status: 404, json: {error: '없음', code: 'note_not_found'}});
    row.attachments = [...row.attachments, {drive_file_id: 'up_' + uploads.length, file_name: name, mime_type: type || 'application/octet-stream', size_bytes: 4}];
    row.updated_at = `2026-11-11T05:00:${String(stamp++).padStart(2, '0')}Z`;
    return r.fulfill({json: {ok: true, note_id: row.id, attachments: row.attachments}});
  });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await openKindMenu(page, 'note'); const kind = basketKindButton(page, 'note'); await expect(kind).toBeVisible(); await kind.click();
  await expect(page.locator('[data-note-row="n-old"]')).toBeVisible();
  return {notes, writes, uploads, errors,
    hold() { gate = new Promise(resolve => { open = resolve; }); },
    release() { open?.(); },
    failWhen(fn) { fail = fn; }};
}
const pdf = name => ({name, mimeType: 'application/pdf', buffer: Buffer.alloc(64 * 1024, 1)});
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const png = name => ({name, mimeType: 'image/png', buffer: PNG});
// NQ1(2026-12-09): 노트 목록 빠른 입력 줄은 없다 — 새 노트는 보기 탭 줄 [+ 새 노트] → 큰 창 하나.
const openNew = async page => { await page.locator('[data-note-list] [data-note-new]').click(); await expect(edWin(page)).toBeVisible(); return edWin(page); };
const dock = page => page.locator('#uploadDock:not([hidden])');
const noFrameWidth = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const width of [412, 1280]) {
  test(`새 노트 [+ 새 노트] 큰 창: 글이 저장되면 창이 바로 닫히고, 파일은 다른 화면으로 가도 그 노트로 끝까지 올라간다 ${width}`, async ({page}) => {
    const f = await fixture(page, width);
    f.hold();
    const win = await openNew(page);
    await win.locator('#edwNoteAttach').setInputFiles([png('현장 사진.png'), pdf('점검표.pdf')]);
    await win.locator('[data-edw-title]').fill('현장 점검 메모');
    await win.locator('[data-edw-save]').click();
    // 글(노트)이 먼저 저장되고 창은 바로 닫힌다(올리는 동안 잠그지 않음).
    await expect(edWin(page)).toHaveCount(0);
    await expect(page.locator('#toast')).toContainText('노트로 저장했어요.');
    await expect.poll(() => f.uploads.length).toBe(1);
    expect(f.writes[0].body).toMatchObject({kind: 'note', title: '현장 점검 메모'});
    // 묶음 전체가 하단바 위 한 줄에서 끝까지(차례를 기다리는 파일도 센다).
    await expect(dock(page)).toContainText('2개 올리는 중');
    expect(await noFrameWidth(page)).toBe(true);
    if (SHOTS) await page.screenshot({path: `${SHOTS}/note-quick-saving-${width}.png`});
    // 다른 화면으로 옮겨도 멈추지 않는다.
    await page.evaluate(() => window.KPTURouter.go('home'));
    await expect(page.locator('#homeView')).toBeVisible();
    f.release();
    await expect.poll(() => f.uploads).toEqual([{noteId: 'new-1', name: '현장 사진.png'}, {noteId: 'new-1', name: '점검표.pdf'}]);
    await expect(dock(page)).toContainText('노트에 사진 1장·파일 1개 올렸어요');
    if (SHOTS) await page.screenshot({path: `${SHOTS}/note-quick-done-${width}.png`});
    expect(f.notes.find(n => n.id === 'new-1').attachments).toHaveLength(2);
    // 돌아가면 그 노트 줄에 첨부가 붙어 있다.
    await page.evaluate(() => window.KPTURouter.go('basket'));
    await expect(page.locator('[data-note-row="new-1"] .nx-clip')).toHaveAttribute('aria-label', '첨부 2개');
    expect(f.errors).toEqual([]);
  });

  test(`새 노트 큰 창: 못 올린 파일은 하단 한 줄에 남고 [다시 올리기]는 못 올린 것만 같은 노트로 보낸다 ${width}`, async ({page}) => {
    const f = await fixture(page, width);
    f.failWhen(name => name === '두번째.pdf');
    const win = await openNew(page);
    await win.locator('#edwNoteAttach').setInputFiles([pdf('첫번째.pdf'), pdf('두번째.pdf')]);
    await win.locator('[data-edw-title]').fill('자료 모음');
    await win.locator('[data-edw-save]').click();
    await expect(edWin(page)).toHaveCount(0);
    const line = dock(page);
    await expect(line).toContainText('노트에 파일 1개 못 올렸어요');
    await expect(line.locator('.up-dock-note')).toContainText('파일 1개 올렸어요');
    const again = line.getByRole('button', {name: '못 올린 파일 다시 올리기'});
    await expect(again).toHaveText('다시 올리기');
    // 누를 때까지 남는다(창은 이미 닫혀 있어 못 올린 줄 모르고 지나가지 않게).
    await page.waitForTimeout(6500); await expect(again).toBeVisible();
    expect(await noFrameWidth(page)).toBe(true);
    if (SHOTS) await page.screenshot({path: `${SHOTS}/note-quick-fail-${width}.png`});
    f.failWhen(() => false);
    await again.click();
    await expect(dock(page)).toContainText('노트에 파일 1개 올렸어요');
    expect(f.uploads).toEqual([{noteId: 'new-1', name: '첫번째.pdf'}, {noteId: 'new-1', name: '두번째.pdf'}, {noteId: 'new-1', name: '두번째.pdf'}]);
    expect(f.notes.find(n => n.id === 'new-1').attachments.map(a => a.file_name)).toEqual(['첫번째.pdf', '두번째.pdf']);
    expect(f.writes.filter(w => w.method === 'POST')).toHaveLength(1); // 노트는 한 번만 만든다
    expect(f.errors).toEqual([]);
  });

  test(`새 노트 큰 창 [저장]: 창이 바로 닫히고 [📎 첨부]는 그 노트로 뒤에서 올라간다 ${width}`, async ({page}) => {
    const f = await fixture(page, width);
    f.hold();
    const win = await openNew(page);
    await win.locator('[data-edw-title]').fill('큰 창 노트');
    await win.locator('#edwNoteAttach').setInputFiles([pdf('붙임.pdf')]);
    await expect(win.locator('[data-basket-file]')).toContainText('붙임.pdf');
    await win.locator('[data-edw-save]').click();
    // 글이 저장되면 창은 올리기를 기다리지 않고 닫힌다.
    await expect(edWin(page)).toHaveCount(0);
    await expect(page.locator('#toast')).toContainText('노트로 저장했어요.');
    await expect.poll(() => f.uploads.length).toBe(1);
    expect(f.writes[0].body).toMatchObject({kind: 'note', title: '큰 창 노트'});
    // 그 노트가 열려도 올리는 중에는 그 노트를 바꾸는 일(고정 등)은 올라간 뒤에 한다(같은 줄 — 노트 화면의 잠금 그대로).
    await expect(dock(page)).toContainText('올리는 중');
    if (SHOTS) await page.screenshot({path: `${SHOTS}/note-window-saving-${width}.png`});
    f.release();
    await expect(dock(page)).toContainText('노트에 파일 1개 올렸어요');
    expect(f.uploads).toEqual([{noteId: 'new-1', name: '붙임.pdf'}]);
    await expect(page.locator('[data-note-detail] [data-note-attachments] .file-line')).toHaveCount(1);
    expect(f.errors).toEqual([]);
  });
}

test('글 저장이 실패하면 큰 창은 닫히지 않고 파일도 보내지 않는다 (412)', async ({page}) => {
  const f = await fixture(page, 412, {postFails: true});
  const win = await openNew(page);
  await win.locator('#edwNoteAttach').setInputFiles([pdf('남는 파일.pdf')]);
  await win.locator('.ed-window-body .ProseMirror').click(); await page.keyboard.insertText('저장 실패 노트');
  await win.locator('[data-edw-save]').click();
  await expect(win.locator('.ed-window-status')).not.toHaveText('');
  await expect(win).toBeVisible();
  await expect(win.locator('[data-basket-file]')).toContainText('남는 파일.pdf');
  expect(f.uploads).toEqual([]);
  expect(f.writes.filter(w => w.method === 'POST')).toHaveLength(1);
});

// 글이 저장돼 창이 닫힌 뒤 그 노트를 다시 읽어 목록에 올리는 뒷일(읽기 답을 기다리는 동안)은 다른 화면으로 가는 것을 막지 않는다.
// 막던 때는 [저장] 직후 누른 다른 화면이 말없이 무시됐다(아래 '늦게 온 뒤로가기' 시험이 여러 번 돌리기에서 드물게 떨어진 원인: 읽기 답보다 이동이 먼저).
for (const width of [412, 1280]) {
  test(`새 노트 [저장] 직후 다른 화면: 저장한 노트를 다시 읽는 중에도 바로 옮겨지고, 그 노트는 목록에만 오른다 ${width}`, async ({page}) => {
    const f = await fixture(page, width);
    await page.evaluate(() => window.KPTUViewLoader.load('files'));
    // 방금 만든 노트를 다시 읽는 요청(id=eq.new-1)을 풀어 줄 때까지 잡아 둔다.
    let open, asked; const held = new Promise(r => { open = r; }), came = new Promise(r => { asked = r; });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes' && u.searchParams.get('id') === 'eq.new-1', async r => { if (r.request().method() !== 'GET') return r.fallback(); asked(); await held; return r.fallback(); });
    const win = await openNew(page);
    await win.locator('[data-edw-title]').fill('현장 점검 메모');
    await win.locator('[data-edw-save]').click();
    await expect(edWin(page)).toHaveCount(0);
    await came; // 다시 읽기를 보냈고 답은 아직 없다
    expect(await page.evaluate(() => window.KPTURouter.go('files', {source: 'menu'}))).toBe(true);
    await expect(page.locator('#filesView')).toBeVisible();
    const at = await page.evaluate(() => window.navigation.currentEntry.index);
    open();
    // 답이 와 목록에 오른 뒤에도(줄이 생김) 파일 화면 그대로이고, 기록 칸도 늘지 않는다(다른 화면에서 노트를 열지 않는다).
    await expect(page.locator('[data-note-row="new-1"]')).toBeAttached();
    await expect(page.locator('#filesView')).toBeVisible();
    expect(await page.evaluate(() => [window.KPTURouter.current, window.navigation.currentEntry.index])).toEqual(['files', at]);
    await page.evaluate(() => window.KPTURouter.go('basket', {source: 'menu', sub: 'note'}));
    await expect(page.locator('[data-note-row="new-1"]')).toBeVisible();
    await expect(page.locator('[data-note-detail]')).toBeHidden();
    expect(await page.evaluate(() => window.navigation.currentEntry.index)).toBe(at + 1);
    expect(f.writes.filter(w => w.method === 'POST')).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });
}

// 저장하고 닫힌 창은 자기 기록 칸을 지우려 뒤로가기를 부른다. 그 뒤로가기가 늦게 와도, 그사이 간 화면을 노트로 되돌리지 않는다(되돌리던 것: PR #5037 발견 6번).
for (const width of [412, 1280]) for (const how of ['api', 'menu', 'openFrom']) {
  test(`새 노트 [저장] 직후 다른 화면: 늦게 온 뒤로가기가 노트로 되돌리지 않는다 ${width} ${how}`, async ({page}) => {
    const f = await fixture(page, width);
    await page.evaluate(() => window.KPTUViewLoader.load('files'));
    const before = await page.evaluate(() => window.navigation.currentEntry.index);
    await page.evaluate(() => {
      const back = history.back.bind(history); window.__backs = 0;
      history.back = () => { window.__backs++; setTimeout(back, 700); };
      window.addEventListener('popstate', () => { window.__popped = (window.__popped || 0) + 1; });
    });
    const win = await openNew(page);
    await win.locator('[data-edw-title]').fill('현장 점검 메모');
    await win.locator('[data-edw-save]').click();
    await expect(edWin(page)).toHaveCount(0);
    expect(await page.evaluate(() => [window.__backs, window.__popped || 0])).toEqual([1, 0]); // 뒤로가기는 불렀고 아직 오지 않았다
    await page.evaluate(how => { if (how === 'openFrom') void window.KPTURouter.openFrom('files'); else window.KPTURouter.go('files', {source: how}); }, how);
    await expect.poll(() => page.evaluate(() => window.__popped || 0)).toBe(1);
    await expect(page.locator('#filesView')).toBeVisible();
    await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('files');
    expect(await page.evaluate(() => [window.KPTURouter.current, window.navigation.currentEntry.index, history.state?.kptuOverlay || null])).toEqual(['files', before + {api: 0, menu: 1, openFrom: 2}[how], null]); // openFrom은 뒤로가기를 기다리는 동안 열린 새 노트의 칸 위에 선다
    // 기록 칸도 어긋나지 않는다: 뒤로 한 번 = 노트.
    if (how !== 'api') { await page.evaluate(() => window.history.go(-1)); await expect(page.locator('#basketView')).toBeVisible(); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('basket'); }
    expect(f.errors).toEqual([]);
  });
}

test('닫은 겹의 뒤로가기가 늦게 와도 그사이 간 화면은 그대로이고 자리도 그 화면 칸에 적힌다 (412)', async ({page}) => {
  const f = await fixture(page, 412);
  await page.evaluate(() => window.KPTUViewLoader.load('files'));
  const before = await page.evaluate(() => window.navigation.currentEntry.index);
  await page.evaluate(async () => {
    const go = history.go.bind(history);
    window.addEventListener('popstate', () => { window.__popped = (window.__popped || 0) + 1; });
    const layer = window.KPTURouter.layer.open('test-layer', {close: () => true});
    history.go = n => { window.__asked = n; setTimeout(() => go(n), 500); };
    void layer.close(); await null; await null;
    window.KPTURouter.go('files', {source: 'menu'});
  });
  expect(await page.evaluate(() => [window.__asked, window.__popped || 0])).toEqual([-1, 0]);
  await expect.poll(() => page.evaluate(() => window.__popped || 0)).toBe(1);
  await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('files');
  await expect(page.locator('#filesView')).toBeVisible();
  expect(await page.evaluate(() => [window.KPTURouter.current, window.navigation.currentEntry.index])).toEqual(['files', before + 1]);
  expect(f.errors).toEqual([]);
});
