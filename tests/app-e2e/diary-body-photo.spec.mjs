import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { edCmd } from './helpers/ed-tools.mjs';
// S67-20 하루 기록 본문 사진(요청함 11/20 07:58): 하루 기록 글 칸에도 노트와 같은 [넣기 ▾] › [사진]. 사진은 그 일기에 올린 사본
// (basket-files 올리기, note_id = 그 일기, Drive "노트 첨부")이고 글에는 drive:<id>만 남는다. 보기는 본인 전용 사진 보기(?action=photo)뿐.
// 글 안 사진은 글 안에만: 그날 사진 칸·달력 칸·[사진 n/20]에는 세지 않는다(metadata.body_photos). 글에서 지우고 저장하면 일기에서도 빠진다.
// 하루 기록 PIN 잠금이 켜져 있으면 풀기 전에는 일기도 사진도 읽지 않는다. 합성 데이터, 폰 412·폴드 884·PC 1280.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const at = '2026-10-05T01:00:00Z';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const DAY = '2026-10-05';
const SHOTS = 'docs/design/screens/s67-20';

function lockRoutes(s) {
  return async page => {
    await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/rpc/app_lock_'), async route => {
      const name = new URL(route.request().url()).pathname.split('/').pop(), body = route.request().postDataJSON() || {};
      const json = v => route.fulfill({ contentType: 'application/json', body: JSON.stringify(v) });
      if (name === 'app_lock_read') return json({ has_pin: true, features: ['diary'], relock: '5m', left: 5, blocked_until: null });
      if (name === 'app_lock_check') return json(body.p_pin === s.pin ? { ok: true, left: 5, blocked_until: null } : { ok: false, left: 4, blocked_until: null });
      return route.fulfill({ status: 404, body: '' });
    });
  };
}

// 하루 기록 요청이 글을 담을 수 있는 칸을 고르는지(select 없음 = 모든 칸). 별칭(a:b)은 원래 칸(b)으로, json 경로(metadata->x)는 그 길 그대로 본다.
function readsText(url) {
  const select = new URL(url).searchParams.get('select');
  if (!select) return true;
  return select.split(',').some(c => { const col = c.split(':').pop().trim(); return col === '*' || ['raw_text', 'doc', 'title', 'metadata'].includes(col); });
}

async function fixture(page, { width = 412, lock = null, attachments = null, failUpload = false } = {}) {
  await page.setViewportSize({ width, height: width >= 1000 ? 900 : 915 });
  const rows = [{ id: 'd5', workspace_id: 'w', kind: 'diary', journal_day: DAY, raw_text: '합성 하루 첫 줄', doc: null, title: null, occurred_at: at, created_at: at, updated_at: '2026-10-05T02:00:00Z', archived_at: null,
    attachments: attachments || [{ drive_file_id: 'day1', file_name: 'IMG_day.jpg', mime_type: 'image/jpeg', size_bytes: 100 }], metadata: {} }];
  let gate = null; // 올리기 답을 붙들어 두는 문(hold → 올리는 중, release → 올라감)
  const errors = [], uploads = [], photoReads = [], prunes = [], writes = [];
  let stamp = 10, n = 0, diaryReads = 0, pic = PNG;
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  // S67-69: 세는 '읽기'는 하루 기록 글을 담은 읽기다. 홈 '오늘 사진'은 하루 기록이 잠겨 있어도 그날 넣은 사진 정보만 읽는다
  // (select=id,journal_day,attachments,body_photos:metadata->body_photos, 2026-11-21 명진 "사진을 안잠그면 홈에서 사진 보여주는거").
  // 그 요청은 세지 않되, select가 없거나(*) 글·제목·doc·metadata 통째를 고르면 여전히 센다 — 잠긴 동안 글을 읽으면 실패한다.
  page.on('request', req => { const u = req.url(); if (u.startsWith(SB + '/rest/v1/app_notes') && /kind=eq\.diary/.test(u) && readsText(u)) diaryReads++; });
  const install = async () => {
    if (lock) await lockRoutes(lock)(page);
    const match = (row, q) => [...q.entries()].every(([k, v]) => { if (['select', 'order', 'limit', 'offset'].includes(k)) return true; const [op, ...rest] = v.split('.'), val = rest.join('.'), cell = k === 'attachments' ? JSON.stringify(row.attachments) : row[k]; return op === 'eq' ? String(cell) === val : op === 'gte' ? String(cell) >= val : op === 'lte' ? String(cell) <= val : true; });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
      const req = r.request(), q = new URL(req.url()).searchParams, method = req.method();
      if (method === 'GET') { if (q.get('metadata')) return r.fulfill({ json: [] }); return r.fulfill({ json: rows.filter(row => match(row, q)).map(x => structuredClone(x)) }); }
      if (method === 'PATCH') { const body = req.postDataJSON(); writes.push({ query: Object.fromEntries(q), body }); const hit = rows.filter(row => match(row, q)); for (const row of hit) Object.assign(row, body, { updated_at: `2026-10-05T03:00:${String(stamp++).padStart(2, '0')}Z` }); return r.fulfill({ json: hit.map(x => structuredClone(x)) }); }
      if (method === 'POST') { const body = req.postDataJSON(); const row = { id: 'd-new-' + (++n), title: null, occurred_at: at, created_at: at, updated_at: '2026-10-05T02:30:00Z', archived_at: null, attachments: [], metadata: {}, doc: null, ...body }; rows.push(row); return r.fulfill({ status: 201, json: [structuredClone(row)] }); }
      return r.fulfill({ status: 500, json: {} });
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_record_links', r => r.fulfill({ json: [] }));
    await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', async r => {
      const req = r.request(), url = new URL(req.url()), action = url.searchParams.get('action');
      if (action === 'photo') { photoReads.push(url.searchParams.get('file_id')); return r.fulfill({ status: 200, contentType: 'image/png', body: pic }); }
      if (action === 'photo-prune') { const body = req.postDataJSON(); prunes.push(body.file_ids); return r.fulfill({ json: { action: 'photo-prune', ok: true, trashed: body.file_ids.length, kept: 0, failed: 0, unknown: 0 } }); }
      if (req.method() !== 'POST') return r.fulfill({ status: 404, json: {} });
      const raw = req.postDataBuffer()?.toString('latin1') || '';
      const noteId = raw.match(/name="note_id"\r\n\r\n([^\r]+)/)?.[1], name = Buffer.from(raw.match(/filename="([^"]*)"/)?.[1] || '', 'latin1').toString('utf8');
      uploads.push({ noteId, name });
      if (gate) await gate.promise;
      if (failUpload) return r.fulfill({ status: 500, json: { code: 'upload_failed' } });
      const row = rows.find(x => x.id === noteId);
      if (!row) return r.fulfill({ status: 404, json: { code: 'note_not_found' } });
      row.attachments = [...row.attachments, { drive_file_id: 'body' + uploads.length, file_name: name, mime_type: 'image/jpeg', size_bytes: PNG.length }];
      row.updated_at = `2026-10-05T04:00:${String(stamp++).padStart(2, '0')}Z`;
      return r.fulfill({ json: { ok: true, note_id: row.id, attachments: row.attachments } });
    });
  };
  await openHome(page, { beforeLoad: install });
  // 캡처용 합성 그림(무늬만, 실제 사진 아님): 사진 보기가 이 그림을 돌려준다.
  pic = Buffer.from((await page.evaluate(() => { const k = document.createElement('canvas'); k.width = 480; k.height = 320; const x = k.getContext('2d'); const g = x.createLinearGradient(0, 0, 480, 320); g.addColorStop(0, '#9fb8a8'); g.addColorStop(1, '#d9c7a4'); x.fillStyle = g; x.fillRect(0, 0, 480, 320); x.fillStyle = '#6f8f7c'; x.beginPath(); x.moveTo(0, 320); x.lineTo(170, 150); x.lineTo(300, 260); x.lineTo(380, 190); x.lineTo(480, 320); x.fill(); x.fillStyle = '#f3e3b5'; x.beginPath(); x.arc(380, 80, 36, 0, 7); x.fill(); return k.toDataURL('image/png'); })).split(',')[1], 'base64');
  const hold = () => { let release; const promise = new Promise(resolve => { release = resolve; }); gate = { promise }; return () => { gate = null; release(); }; };
  return { rows, uploads, photoReads, prunes, writes, errors, hold, reads: () => diaryReads };
}
const cell = page => page.locator(`#diaryRoot [data-diary-day="${DAY}"]`);
const editorOf = page => page.locator('#diaryRoot [data-diary-editor]');
const field = ed => ed.locator('[data-diary-text] .ProseMirror');
async function insertPhoto(page, ed, width, name = '현장.png', withMenu = true) {
  const box = ed.locator('[data-diary-text]');
  await field(ed).click(); await page.keyboard.press('Control+End');
  const chooser = page.waitForEvent('filechooser');
  await edCmd(box, 'photo');
  // 위에 올린 사진이 있으면 [사진]은 먼저 작은 고르기 메뉴를 연다(요청함 12/05): '새 사진 업로드'를 누른다. 폰은 [넣기] 목록이 닫힌 뒤에 뜬다.
  const menu = page.locator('#diaryPhotoInlineMenu');
  if (withMenu) { await expect(menu.locator('[data-diary-choose="new"]')).toBeVisible(); await menu.locator('[data-diary-choose="new"]').click(); }
  await (await chooser).setFiles([{ name, mimeType: 'image/png', buffer: PNG }]);
}
// 하루 기록 [저장]은 올라가는 사진을 기다리지 않고 글부터 저장하고 창을 닫는다(요청 3665 ②). 뒤 줄이 사진 자리를 채운 뒤의 서버 줄을 본다:
// 붙은 사진 · 글 안 사진 표 · 글 속 사진 자리가 모두 그 사진이어야 한다.
const bodyFilled = (f, attached, body) => expect.poll(() => {
  const row = f.rows[0], doc = JSON.stringify(row.doc);
  return { attached: row.attachments.map(a => a.drive_file_id), body: row.metadata.body_photos, inText: body.every(id => doc.includes(`"src":"drive:${id}"`)) };
}).toEqual({ attached, body, inText: true });
// 넣은 사진이 다 올라가 글 속 자리가 진짜 사진이 된 때(서버가 받았고, 글 칸의 '올리는 중' 표시도 사라짐).
async function photoUp(f, ed, ids) {
  await expect.poll(() => f.rows[0].attachments.map(a => a.drive_file_id)).toEqual(ids);
  await expect(field(ed).locator('.ed-photo-wait')).toHaveCount(0);
}
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });

for (const width of [412, 884, 1280]) {
  test(`[넣기] › [사진] → 저장 → 다시 열기: 글 안에만 보이고 그날 사진 칸·[사진 n/20]에는 없다 (${width})`, async ({ page }) => {
    const f = await fixture(page, { width });
    await page.evaluate(() => window.KPTURouter.go('diary'));
    await expect(page.locator('#diaryView')).toBeVisible();
    await cell(page).click();
    await page.locator('#diaryRoot [data-diary-edit]').click();
    const ed = editorOf(page);
    await expect(field(ed)).toBeVisible();
    await expect(ed.locator('[data-diary-count]')).toHaveText('1/20');
    await insertPhoto(page, ed, width);
    await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
    await expect.poll(() => f.uploads).toEqual([{ noteId: 'd5', name: '현장.jpg' }]); // 그날 사진과 같이 줄인 사본(JPEG)이 올라간다
    await photoUp(f, ed, ['day1', 'body1']); // 이 시험은 올라간 사진의 저장을 본다(올라가는 중의 저장은 아래 '글에서 사진을 지우고' 시험이 붙들어 본다)
    // 그날 사진 칸에는 들어가지 않는다(있던 1장 그대로).
    await expect(ed.locator('.diary-thumb')).toHaveCount(1);
    await expect(ed.locator('[data-diary-count]')).toHaveText('1/20');
    await page.keyboard.press('Control+End'); await page.keyboard.insertText('사진 아래 합성 글');
    await shot(page, `edit-${width}`);
    await ed.locator('[data-diary-save]').click();
    await expect(ed).toBeHidden();
    await bodyFilled(f, ['day1', 'body1'], ['body1']);
    const row = f.rows[0];
    const saved = JSON.stringify(row.doc);
    expect(saved).toContain('"src":"drive:body1"'); expect(saved).not.toMatch(/https?:|blob:/);
    expect(row.raw_text).toContain('[사진]');
    // 읽기 화면: 글 안에 사진, 그날 사진 격자에는 있던 1장만, 달력 칸은 '사진 1장'.
    const detail = page.locator('#diaryRoot [data-diary-detail]');
    await expect(detail.locator('[data-diary-text-view] img.ed-photo-img')).toHaveCount(1);
    await expect(detail.locator('[data-diary-photos] [data-diary-photo]')).toHaveCount(1);
    await expect(detail.locator('[data-diary-photos] [data-diary-photo="body1"]')).toHaveCount(0);
    await expect(cell(page)).toHaveAttribute('aria-label', /사진 1장/);
    await shot(page, `read-${width}`);
    // 다시 열기: 글 칸 안에 그 사진이 그대로 보인다.
    await detail.locator('[data-diary-edit]').click();
    await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
    await expect(ed.locator('.diary-thumb')).toHaveCount(1);
    expect(f.photoReads.every(id => ['day1', 'body1'].includes(id))).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(f.errors).toEqual([]);
  });
}

test('잠금 켬: 풀기 전에는 하루 기록·사진을 읽지 않고, PIN을 넣으면 글 안 사진이 보인다 (412)', async ({ page }) => {
  const f = await fixture(page, { width: 412, lock: { pin: '2580' } });
  f.rows[0].doc = { v: 'ed1', doc: { type: 'doc', content: [{ type: 'paragraph', attrs: { style: 'body2' }, content: [{ type: 'text', text: '합성 하루 첫 줄' }] }, { type: 'image', attrs: { src: 'drive:body9', alt: '' } }] } };
  f.rows[0].raw_text = '합성 하루 첫 줄\n\n[사진]';
  f.rows[0].attachments.push({ drive_file_id: 'body9', file_name: '본문.jpg', mime_type: 'image/jpeg', size_bytes: 100 });
  f.rows[0].metadata = { body_photos: ['body9'] };
  const before = f.reads(), photosBefore = f.photoReads.length;
  await page.evaluate(() => window.KPTURouter.go('diary', { source: 'delegated' }));
  const pad = page.locator('#lockView .lk-pad');
  await expect(pad.locator('.lk-title')).toHaveText('하루 기록 잠김');
  await expect(page.locator('#diaryView')).toBeHidden();
  expect(f.reads()).toBe(before);
  expect(f.photoReads.length).toBe(photosBefore);
  await shot(page, 'locked-412');
  for (const d of '2580') await page.locator(`#lockView [data-lk-key="${d}"]`).click();
  await expect(page.locator('#diaryView')).toBeVisible();
  await cell(page).click();
  const detail = page.locator('#diaryRoot [data-diary-detail]');
  await expect(detail.locator('[data-diary-text-view] img.ed-photo-img')).toHaveCount(1);
  await expect(detail.locator('[data-diary-photos] [data-diary-photo]')).toHaveCount(1);
  await expect(cell(page)).toHaveAttribute('aria-label', /사진 1장/);
  expect(f.photoReads).toContain('body9');
  expect(f.errors).toEqual([]);
});

test('글에서 사진을 지우고 저장하면 그 사진은 하루 기록에서도 빠지고 Drive 휴지통으로 간다(그날 사진으로 남지 않음)', async ({ page }) => {
  const f = await fixture(page, { width: 1280 });
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await cell(page).click();
  await page.locator('#diaryRoot [data-diary-edit]').click();
  const ed = editorOf(page);
  await expect(field(ed)).toBeVisible();
  const release = f.hold(); // 올리기 답을 붙들어, 늘 '올라가는 중에 저장'이 되게 한다
  await insertPhoto(page, ed, 1280);
  await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
  await expect.poll(() => f.uploads.length).toBe(1);
  await ed.locator('[data-diary-save]').click();
  await expect(ed).toBeHidden();
  expect(f.rows[0].raw_text).not.toContain('[사진]'); // 아직 '올리는 중' 자리
  release();
  await bodyFilled(f, ['day1', 'body1'], ['body1']);
  expect(f.rows[0].raw_text).toMatch(/^합성 하루 첫 줄\n+\[사진\]$/); // 사진이 채워지면 글자 사본에도 표시가 선다
  await expect(page.locator('#diaryRoot [data-diary-detail] [data-diary-text-view] img.ed-photo-img')).toHaveCount(1); // 읽기 화면도 채운 글로 바뀐 뒤 수정을 연다
  await page.locator('#diaryRoot [data-diary-detail] [data-diary-edit]').click();
  await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
  // 사진을 눌러 고르고 지운다.
  await field(ed).locator('.ed-photo').click();
  await page.keyboard.press('Delete');
  await expect(field(ed).locator('.ed-photo')).toHaveCount(0);
  await ed.locator('[data-diary-save]').click();
  await expect(ed).toBeHidden();
  const row = f.rows[0];
  expect(row.attachments.map(a => a.drive_file_id)).toEqual(['day1']);
  expect(row.metadata.body_photos).toBeUndefined();
  await expect.poll(() => f.prunes).toEqual([['body1']]); // Drive 휴지통 보내기는 저장을 기다리게 하지 않는다(뒤에서)
  await expect(page.locator('#diaryRoot [data-diary-detail] [data-diary-photos] [data-diary-photo]')).toHaveCount(1);
  expect(f.errors).toEqual([]);
});

test('저장하지 않고 닫으면 글에 넣은 사진도 다시 뺀다(하루 기록은 그대로)', async ({ page }) => {
  const f = await fixture(page, { width: 412 });
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await cell(page).click();
  await page.locator('#diaryRoot [data-diary-edit]').click();
  const ed = editorOf(page);
  await expect(field(ed)).toBeVisible();
  await insertPhoto(page, ed, 412);
  await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
  await photoUp(f, ed, ['day1', 'body1']); // 다 올라간 사진이라야 닫을 때 '다시 빼기'를 본다(보내는 중이면 앱은 보내기를 멈춘다)
  await ed.locator('.diary-actions [data-diary-editor-close]').click();
  expect(await answerAsk(page, true)).toContain('저장하지 않고 닫을까요?'); // 글에 사진을 넣었으니 늘 묻는다(한 번 보고 가르지 않음)
  await expect(ed).toBeHidden();
  await expect.poll(() => f.rows[0].attachments.map(a => a.drive_file_id)).toEqual(['day1']);
  await expect.poll(() => f.prunes).toEqual([['body1']]);
  expect(f.rows[0].raw_text).toBe('합성 하루 첫 줄');
  expect(f.errors).toEqual([]);
});

// 요청함 12/05 "일기에 추가한 사진 본문에 삽입 가능하게"(시안 A 썸네일 메뉴 + C [넣기 ▸ 사진] 고르기): 이미 올린 사진을 커서 자리에 넣는다.
// 넣으면 위 줄에서 빠지고(저장하면 metadata.body_photos), 사진 파일 수·올린 사진 수는 그대로다(새 올리기·DB 변경 없음). 폰 412·PC 1280.
for (const width of [412, 884, 1280]) {
  for (const way of ['A 썸네일 메뉴', 'C [넣기 ▸ 사진]']) {
    test(`위 줄 사진 본문에 넣기 ${way} → 위 줄에서 빠짐 → 저장 → 읽기 화면 글 안 → 다시 열기 (${width})`, async ({ page }) => {
      const f = await fixture(page, { width });
      await page.evaluate(() => window.KPTURouter.go('diary'));
      await cell(page).click();
      await page.locator('#diaryRoot [data-diary-edit]').click();
      const ed = editorOf(page);
      await expect(field(ed)).toBeVisible();
      await expect(ed.locator('.diary-thumb')).toHaveCount(1);
      await field(ed).click(); await page.keyboard.press('Control+End');
      await page.keyboard.insertText('점심은 간단히 먹었다.');
      await shot(page, `inline-before-${width}`);
      if (way.startsWith('A')) {
        await ed.locator('[data-diary-thumb-menu="day1"]').click();
        await page.locator('#diaryPhotoInlineMenu [data-diary-inline-do]').click();
      } else {
        await edCmd(ed.locator('[data-diary-text]'), 'photo');
        await expect(page.locator('#diaryPhotoInlineMenu [data-diary-choose="new"]')).toBeVisible();
        await shot(page, `inline-choose-${width}`);
        await page.locator('#diaryPhotoInlineMenu [data-diary-choose="day1"]').click();
      }
      await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
      await expect.poll(() => field(ed).locator('img.ed-photo-img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0); // 빈 칸·↻ 다시 불러오기가 아니라 진짜 사진
      await expect.poll(() => f.photoReads.includes('day1')).toBe(true);
      await expect(ed.locator('.diary-thumb')).toHaveCount(0);
      expect(f.uploads).toEqual([]);
      await shot(page, `inline-after-${width}`);
      await ed.locator('[data-diary-save]').click();
      await expect(ed).toBeHidden();
      const row = f.rows[0];
      expect(row.attachments.map(a => a.drive_file_id)).toEqual(['day1']);
      expect(row.metadata.body_photos).toEqual(['day1']);
      expect(JSON.stringify(row.doc)).toContain('"src":"drive:day1"');
      const detail = page.locator('#diaryRoot [data-diary-detail]');
      await expect(detail.locator('[data-diary-text-view] img.ed-photo-img')).toHaveCount(1);
      await expect(detail.locator('[data-diary-photos] [data-diary-photo]')).toHaveCount(0);
      await detail.locator('[data-diary-edit]').click();
      await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
      await expect(ed.locator('.diary-thumb')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(f.errors).toEqual([]);
    });
  }
}

test('본문에 넣은 사진을 글에서 지우고 저장하면 일기에서도 빠진다(지금 규칙 그대로) (412)', async ({ page }) => {
  const f = await fixture(page, { width: 412 });
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await cell(page).click();
  await page.locator('#diaryRoot [data-diary-edit]').click();
  const ed = editorOf(page);
  await expect(field(ed)).toBeVisible();
  await ed.locator('[data-diary-thumb-menu="day1"]').click();
  await page.locator('#diaryPhotoInlineMenu [data-diary-inline-do]').click();
  await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
  await field(ed).locator('img.ed-photo-img').click();
  await page.keyboard.press('Delete');
  await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(0);
  await ed.locator('[data-diary-save]').click();
  await expect(ed).toBeHidden();
  expect(f.rows[0].attachments.map(a => a.drive_file_id)).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('올리는 중인 사진은 꺼져 있다가 올라간 뒤에 켜지고, 그 사진도 [본문에 넣기]로 들어간다 (412)', async ({ page }) => {
  const f = await fixture(page, { width: 412 });
  const release = f.hold();
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await cell(page).click();
  await page.locator('#diaryRoot [data-diary-edit]').click();
  const ed = editorOf(page);
  await expect(field(ed)).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await ed.locator('[data-diary-pick]').click();
  await (await chooser).setFiles([{ name: '새.png', mimeType: 'image/png', buffer: PNG }]);
  const open = ed.locator('[data-diary-thumb-menu]:not([data-diary-thumb-menu="day1"])');
  await expect(open).toHaveCount(1);
  await expect.poll(() => f.uploads.length).toBe(1); // 서버가 받았지만 답은 아직(올리는 중)
  await expect(open).toBeDisabled();
  release(); // 가짜 서버 답이 간다 → 올라감
  await expect(open).toBeEnabled();
  await expect(open).toHaveAttribute('data-diary-thumb-menu', 'body1');
  await open.click();
  await page.locator('#diaryPhotoInlineMenu [data-diary-inline-do]').click();
  await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
  await expect(ed.locator('.diary-thumb')).toHaveCount(1);
  await ed.locator('[data-diary-save]').click();
  await expect(ed).toBeHidden();
  expect(f.rows[0].attachments.map(a => a.drive_file_id)).toEqual(['day1', 'body1']);
  expect(f.rows[0].metadata.body_photos).toEqual(['body1']);
  expect(f.errors).toEqual([]);
});

// 시안 C에서 이 창에서 방금 올린 사진도 '위에 올린 사진' 목록에 나오고 고를 수 있다. 올라가지 못한 사진은 목록에도 단추에도 없다.
test('[넣기 ▸ 사진]: 방금 올린 사진도 고를 수 있다 (412)', async ({ page }) => {
  const f = await fixture(page, { width: 412 });
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await cell(page).click();
  await page.locator('#diaryRoot [data-diary-edit]').click();
  const ed = editorOf(page);
  await expect(field(ed)).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await ed.locator('[data-diary-pick]').click();
  await (await chooser).setFiles([{ name: '새.png', mimeType: 'image/png', buffer: PNG }]);
  await expect(ed.locator('[data-diary-thumb-menu="body1"]')).toBeEnabled();
  await field(ed).click(); await page.keyboard.press('Control+End');
  await edCmd(ed.locator('[data-diary-text]'), 'photo');
  const menu = page.locator('#diaryPhotoInlineMenu');
  await expect(menu.locator('[data-diary-choose="body1"]')).toBeVisible();
  await expect(menu.locator('[data-diary-choose]')).toHaveCount(3); // 새 사진 업로드 + 사진 2장
  await menu.locator('[data-diary-choose="body1"]').click();
  await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
  await expect(ed.locator('[data-diary-thumb-menu="body1"]')).toHaveCount(0);
  await expect(ed.locator('.diary-thumb')).toHaveCount(1);
  expect(f.uploads.length).toBe(1);
  expect(f.errors).toEqual([]);
});

test('올리기에 실패한 사진은 [본문에 넣기]가 꺼진 채이고 고르기 목록에도 없다 (412)', async ({ page }) => {
  const f = await fixture(page, { width: 412, failUpload: true });
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await cell(page).click();
  await page.locator('#diaryRoot [data-diary-edit]').click();
  const ed = editorOf(page);
  await expect(field(ed)).toBeVisible();
  const chooser = page.waitForEvent('filechooser');
  await ed.locator('[data-diary-pick]').click();
  await (await chooser).setFiles([{ name: '새.png', mimeType: 'image/png', buffer: PNG }]);
  await expect.poll(() => f.uploads.length).toBeGreaterThan(0);
  const open = ed.locator('[data-diary-thumb-menu]:not([data-diary-thumb-menu="day1"])');
  await expect(open).toBeDisabled();
  await field(ed).click();
  await edCmd(ed.locator('[data-diary-text]'), 'photo');
  const menu = page.locator('#diaryPhotoInlineMenu');
  await expect(menu.locator('[data-diary-choose="new"]')).toBeVisible();
  await expect(menu.locator('[data-diary-choose]')).toHaveCount(2); // 새 사진 업로드 + 있던 사진 1장뿐
});

for (const width of [412, 1280]) {
  test(`위 줄 사진이 없으면 [넣기 ▸ 사진]은 메뉴 없이 바로 파일 고르기를 연다 (${width})`, async ({ page }) => {
    const f = await fixture(page, { width, attachments: [] });
    await page.evaluate(() => window.KPTURouter.go('diary'));
    await cell(page).click();
    await page.locator('#diaryRoot [data-diary-edit]').click();
    const ed = editorOf(page);
    await expect(field(ed)).toBeVisible();
    await insertPhoto(page, ed, width, '현장.png', false);
    await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
    await expect(page.locator('#diaryPhotoInlineMenu')).toBeHidden();
    await expect.poll(() => f.uploads.length).toBe(1);
    expect(f.errors).toEqual([]);
  });
}

// 사진 20장 한도: 본문에 넣어도 첨부 수(한도 합계)는 그대로라 새 사진 올리기는 계속 막혀 있고, 저장해도 첨부 20개 그대로다.
test('사진이 20장 찬 일기: 위 사진을 본문에 넣어도 첨부 20개·올리기 막힘 그대로 (412)', async ({ page }) => {
  const all = Array.from({ length: 20 }, (_, i) => ({ drive_file_id: `day${i + 1}`, file_name: `IMG_${i + 1}.jpg`, mime_type: 'image/jpeg', size_bytes: 100 }));
  const f = await fixture(page, { width: 412, attachments: all });
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await cell(page).click();
  await page.locator('#diaryRoot [data-diary-edit]').click();
  const ed = editorOf(page);
  await expect(field(ed)).toBeVisible();
  await expect(ed.locator('[data-diary-pick]')).toBeDisabled();
  await ed.locator('[data-diary-thumb-menu="day3"]').click();
  await page.locator('#diaryPhotoInlineMenu [data-diary-inline-do]').click();
  await expect(field(ed).locator('img.ed-photo-img')).toHaveCount(1);
  await expect(ed.locator('[data-diary-pick]')).toBeDisabled();
  await ed.locator('[data-diary-save]').click();
  await expect(ed).toBeHidden();
  expect(f.rows[0].attachments.length).toBe(20);
  expect(f.rows[0].metadata.body_photos).toEqual(['day3']);
  expect(f.errors).toEqual([]);
});

// 12/05 13:20 폰 실기기: 위 줄 사진 아래에서 [본문에 넣기] 작은 메뉴가 그 사진의 코멘트(선택) 칸 위에 얹혀 글자가 겹쳐 보였다(헤드리스 가짜 사진 시험은 못 잡음).
// 겹침은 화면 글자 모양이 아니라 요소 상자(getBoundingClientRect)가 겹치는지로 본다. 폭 360·390·412, 큰 글자·확대는 더 좁은 폭(280)으로 대신한다.
const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
const PHOTOS = n => Array.from({ length: n }, (_, i) => ({ drive_file_id: `day${i + 1}`, file_name: `IMG_${i + 1}.jpg`, mime_type: 'image/jpeg', size_bytes: 100 }));
async function openEditor(page, width, n) {
  const f = await fixture(page, { width, attachments: PHOTOS(n) });
  await page.evaluate(() => window.KPTURouter.go('diary'));
  await cell(page).click();
  await page.locator('#diaryRoot [data-diary-edit]').click();
  const ed = editorOf(page);
  await expect(field(ed)).toBeVisible();
  await expect(ed.locator('.diary-thumb')).toHaveCount(n);
  return { f, ed };
}
for (const width of [280, 360, 390, 412]) {
  for (const n of [0, 1, 3]) {
    test(`하루 기록 수정 창: 사진 ${n}장일 때 줄 요소가 서로 겹치지 않고 옆으로 삐져나가지 않는다 (${width})`, async ({ page }) => {
      const { f, ed } = await openEditor(page, width, n);
      const boxes = await ed.evaluate(root => {
        const r = el => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
        const list = [];
        const add = (name, el) => { if (el && el.getClientRects().length) list.push({ name, ...r(el) }); };
        add('위 줄(날짜·사진 단추)', root.querySelector('.diary-edit-top'));
        root.querySelectorAll('.diary-thumb-cell').forEach((c, i) => { add(`사진 ${i + 1} 썸네일`, c.querySelector('.diary-thumb')); add(`사진 ${i + 1} 코멘트`, c.querySelector('.diary-comment')); });
        add('글 칸', root.querySelector('.diary-doc'));
        // 저장 줄은 화면 아래에 붙어 따라오는 줄(save-row-sticky)이라 긴 글 위에 얹히는 것이 원래 모양이다 — 겹침 검사에서 뺀다.
        const own = r(root);
        return { list, own, scrollW: document.documentElement.scrollWidth, innerW: innerWidth, overflowX: [...root.querySelectorAll('*')].filter(e => e.getClientRects().length && !e.closest('.diary-doc') && r(e).right > own.right + 1).map(e => e.className || e.tagName) };
      });
      for (let i = 0; i < boxes.list.length; i++) for (let j = i + 1; j < boxes.list.length; j++) expect(overlap(boxes.list[i], boxes.list[j]), `${boxes.list[i].name} × ${boxes.list[j].name}`).toBe(false);
      expect(boxes.overflowX).toEqual([]);
      expect(boxes.scrollW).toBeLessThanOrEqual(boxes.innerW);
      expect(f.errors).toEqual([]);
    });
  }
  test(`위 줄 사진 메뉴 [본문에 넣기]는 그 사진·코멘트 칸을 가리지 않고 화면 안에 뜬다 (${width})`, async ({ page }) => {
    const { f, ed } = await openEditor(page, width, 3);
    for (const id of ['day1', 'day3']) {
      await ed.locator(`[data-diary-thumb-menu="${id}"]`).click();
      const menu = page.locator('#diaryPhotoInlineMenu');
      await expect(menu.locator('[data-diary-inline-do]')).toBeVisible();
      const got = await page.evaluate(id => {
        const r = el => { const b = el.getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom }; };
        const cellEl = document.querySelector(`[data-diary-thumb="${id}"]`).closest('.diary-thumb-cell');
        return { menu: r(document.getElementById('diaryPhotoInlineMenu')), thumb: r(cellEl.querySelector('.diary-thumb')), comment: r(cellEl.querySelector('.diary-comment')), vw: document.documentElement.clientWidth, vh: innerHeight };
      }, id);
      expect(overlap(got.menu, got.thumb), `메뉴 × ${id} 썸네일`).toBe(false);
      expect(overlap(got.menu, got.comment), `메뉴 × ${id} 코멘트 칸`).toBe(false);
      expect(got.menu.left).toBeGreaterThanOrEqual(0); expect(got.menu.right).toBeLessThanOrEqual(got.vw); expect(got.menu.bottom).toBeLessThanOrEqual(got.vh);
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
    }
    expect(f.errors).toEqual([]);
  });
}
