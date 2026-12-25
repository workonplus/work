// DIARY-날짜바꾸기(요청 5190): 저장한 하루 기록의 날짜를 [수정] 창에서 바꾼다. 가짜 서버(합성 자료)는 하루 한 건·읽은 판 그대로일 때만 저장을 흉내 낸다.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {expectDiaryDay} from './helpers/screen-title.mjs';
import {typeInto} from './helpers/note-editor.mjs';
import {answerAsk, noticeText} from './helpers/small-notice.mjs';
import {installDraftServer} from './helpers/input-draft-server.mjs';
import {openReviewHome} from './helpers/review-report-server.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', at = '2026-10-05T01:00:00Z';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const SIZES = [[1280, 900], [412, 915], [360, 780], [344, 882]];
const TAKEN = '그 날은 이미 하루 기록이 있어요.';
const ID = n => `00000000-0000-4000-8000-0000000000${n}`;
const photo = id => ({drive_file_id: id, file_name: id + '.jpg', mime_type: 'image/jpeg', size_bytes: 1200});
const doc = {v: 'ed1', doc: {type: 'doc', content: [{type: 'paragraph', content: [{type: 'text', text: '가을 산책', marks: [{type: 'strong'}]}, {type: 'text', text: ' 가상 기록'}]}]}};
const diary = (id, day, text, more = {}) => ({id: ID(id), workspace_id: 'w', kind: 'diary', title: null, journal_day: day, raw_text: text, doc: null, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, ...more});
const seed = () => [
  diary('d3', '2026-10-03', '가을 산책 가상 기록', {doc, attachments: [photo('pa'), photo('pb')], metadata: {photo_comments: {pa: '첫 사진 코멘트'}, pinned_at: at, starred_at: at, photo_origins: {pb: 'onedrive:X1'}}}),
  diary('d4', '2026-10-04', '글만 쓴 날'),
];
async function fixture(page, {width = 412, height = 915, rows = seed(), stars = [], beforeLoad} = {}) {
  const f = {rows, stars, writes: [], errors: [], uploads: 0, hold: null, holdUpload: null, beforePatch: null};
  let n = 0; const stamp = () => `2026-10-06T03:00:${String(++n).padStart(2, '0')}Z`;
  f.stamp = stamp; f.row = id => rows.find(r => r.id === ID(id)); f.on = day => rows.filter(r => r.kind === 'diary' && r.journal_day === day);
  page.on('pageerror', e => f.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) f.errors.push(m.text()); });
  await page.setViewportSize({width, height});
  await openHome(page, {beforeLoad});
  const match = (row, q) => [...q.entries()].every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset'].includes(k)) return true;
    const [op, ...rest] = v.split('.'), val = rest.join('.'), cell = String(k.startsWith('metadata->>') ? row.metadata?.[k.slice(11)] ?? null : row[k]);
    return op === 'eq' ? cell === val : op === 'gte' ? cell >= val : op === 'lte' ? cell <= val : op === 'in' ? val.slice(1, -1).split(',').includes(cell) : true;
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, method = req.method(), json = (body, status = 200) => r.fulfill({status, json: body});
    if (method === 'GET') return json(q.get('metadata') ? [] : structuredClone(rows.filter(row => match(row, q))));
    if (method === 'DELETE') { const hit = rows.filter(row => match(row, q)); for (const row of hit) rows.splice(rows.indexOf(row), 1); return json(hit); }
    const body = req.postDataJSON(); f.writes.push({method, query: Object.fromEntries(q), body});
    const dup = (day, id) => rows.some(x => x.kind === 'diary' && x.id !== id && x.journal_day === day);
    if (method === 'POST') {
      if (dup(body.journal_day)) return json({code: '23505'}, 409);
      const row = {...diary('e' + ++n, body.journal_day, body.raw_text), ...body, updated_at: stamp()}; rows.push(row); return json([row], 201);
    }
    if (f.beforePatch) { const act = f.beforePatch; f.beforePatch = null; await act(body); }
    const hit = rows.filter(row => match(row, q));
    for (const row of hit) { if (body.journal_day && dup(body.journal_day, row.id)) return json({code: '23505'}, 409); Object.assign(row, structuredClone(body)); }
    return json(structuredClone(hit));
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const hit = s => (!q.get('item_key') || (q.get('item_key').startsWith('eq.') ? s.item_key === q.get('item_key').slice(3) : q.get('item_key').slice(4, -1).split(',').includes(s.item_key)))
      && q.getAll('taken_day').every(v => v.startsWith('gte.') ? s.taken_day >= v.slice(4) : s.taken_day <= v.slice(4));
    if (req.method() === 'GET') return r.fulfill({json: f.stars.filter(hit)});
    if (req.method() === 'DELETE') { f.stars = f.stars.filter(s => !hit(s)); return r.fulfill({json: []}); }
    const {source, item_key, taken_day} = req.postDataJSON(); f.stars.push({source, item_key, taken_day}); return r.fulfill({status: 201, json: [{}]});
  });
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', async r => {
    const req = r.request(), u = new URL(req.url()), action = u.searchParams.get('action');
    if (action === 'photo') return r.fulfill({status: 200, contentType: 'image/png', body: PNG});
    if (action === 'photo-prune') return r.fulfill({json: {action, ok: true, trashed: req.postDataJSON().file_ids.length, kept: 0, failed: 0, unknown: 0}});
    if (action === 'note-delete') { const id = req.postDataJSON().note_id; rows.splice(rows.findIndex(x => x.id === id), 1); return r.fulfill({json: {action, note_id: id, attachments_total: 0, trashed: 0, failed: 0, unknown: 0, ok: true, note_deleted: true}}); }
    await f.holdUpload;
    const raw = req.postDataBuffer().toString('latin1'), row = rows.find(x => x.id === raw.match(/name="note_id"\r\n\r\n([^\r]+)/)?.[1]);
    if (!row) return r.fulfill({status: 404, json: {code: 'note_not_found'}});
    row.attachments = [...row.attachments, photo('up' + ++f.uploads)]; row.updated_at = stamp();
    return r.fulfill({json: {ok: true, note_id: row.id, attachments: row.attachments}});
  });
  return f;
}
const cell = (page, day) => page.locator(`#diaryRoot [data-diary-day="${day}"]`);
const ed = page => page.locator('#diaryRoot [data-diary-editor]'), dateOf = page => ed(page).locator('[data-diary-date]');
const field = page => ed(page).locator('[data-diary-text] .ProseMirror'), text = page => page.locator('#diaryRoot [data-diary-text-view]');
const goDiary = page => page.evaluate(() => { void window.KPTURouter.go('diary'); });
async function edit(page, day) {
  await goDiary(page); await cell(page, day).click();
  await page.locator('#diaryRoot [data-diary-edit]').click(); await expect(field(page)).toBeVisible(); await expect(dateOf(page)).toBeEnabled();
}
const save = page => ed(page).locator('[data-diary-save]').click();
const undo = page => page.locator('#kptuNotice .kptu-notice-undo').click();
const shot = async (page, name) => { if (process.env.CAPTURE_DIR) await page.screenshot({path: `${process.env.CAPTURE_DIR}/${name}-${page.viewportSize().width}.png`}); };
const kept = ({journal_day, updated_at, ...rest}) => rest;

for (const [width, height] of SIZES) {
  test(`옮기기 ${width}: 글 모양·사진·코멘트·고정·별표·연결이 같은 기록 그대로 새 날짜로, 새로고침해도 그 날짜, [되돌리기]면 원래 날짜`, async ({page}) => {
    const f = await fixture(page, {width, height}), before = structuredClone(f.row('d3'));
    await edit(page, '2026-10-03'); await shot(page, 'edit');
    await dateOf(page).fill('2026-10-01'); await expect(dateOf(page)).toHaveValue('2026-10-01'); expect(f.writes).toEqual([]);
    await save(page); await expect(ed(page)).toBeHidden();
    expect(await noticeText(page)).toBe('하루 기록을 10월 1일로 옮겼어요.'); await shot(page, 'moved');
    await expectDiaryDay(page, '10월 1일 목요일'); await expect(text(page).locator('strong')).toHaveText('가을 산책');
    await expect(page.locator('#diaryRoot [data-diary-grid] .diary-grid-item')).toHaveCount(2);
    await expect(cell(page, '2026-10-01')).toHaveAttribute('aria-label', '10월 1일, 사진 2장'); await expect(cell(page, '2026-10-03').locator('img,[data-diary-dot]')).toHaveCount(0);
    // 같은 행의 날짜 칸 하나만 바뀐다(이어진 기록은 행 번호로 잇는다).
    expect(f.writes).toHaveLength(1); expect(Object.keys(f.writes[0].body).sort()).toEqual(['journal_day', 'updated_at']);
    expect(f.row('d3').journal_day).toBe('2026-10-01'); expect(kept(f.row('d3'))).toEqual(kept(before));
    await undo(page);
    await expect(page.locator('#kptuNotice')).toContainText('되돌렸어요'); await expectDiaryDay(page, '10월 3일 토요일'); await expect(text(page)).toContainText('가을 산책');
    await expect(cell(page, '2026-10-01').locator('img')).toHaveCount(0); await expect(cell(page, '2026-10-03').locator('img')).toHaveCount(1);
    expect(f.row('d3').journal_day).toBe('2026-10-03'); expect(kept(f.row('d3'))).toEqual(kept(before));
    // 글과 날짜를 함께: 한 번의 저장.
    f.writes.length = 0; await page.locator('#diaryRoot [data-diary-edit]').click(); await typeInto(page, field(page), '고쳐 쓴 글'); await dateOf(page).fill('2026-10-02'); await save(page);
    await expect(text(page)).toHaveText('고쳐 쓴 글'); await expectDiaryDay(page, '10월 2일 금요일');
    expect(f.writes[0].body).toMatchObject({journal_day: '2026-10-02', raw_text: '고쳐 쓴 글'}); expect(f.on('2026-10-03')).toEqual([]);
    await page.reload(); await expectDiaryDay(page, '10월 2일 금요일'); await expect(text(page)).toHaveText('고쳐 쓴 글');
    expect(f.errors).toEqual([]);
  });

  test(`이미 있음 ${width}: 덮지 않고 알린 뒤 날짜를 되돌린다. [저장] 직전에 다른 기기가 만든 날도 같고 쓴 글은 창에 남는다`, async ({page}) => {
    const f = await fixture(page, {width, height}), other = structuredClone(f.row('d4'));
    await edit(page, '2026-10-03');
    await dateOf(page).fill('2026-10-04'); expect(await noticeText(page)).toBe(TAKEN); await shot(page, 'taken'); await expect(dateOf(page)).toHaveValue('2026-10-03');
    // 앞서 고른 빈 날이 있으면 그 날로 되돌린다.
    await dateOf(page).fill('2026-10-02'); await page.waitForTimeout(200); await dateOf(page).fill('2026-10-04'); await expect(dateOf(page)).toHaveValue('2026-10-02');
    await typeInto(page, field(page), '고친 글'); f.beforePatch = () => { f.rows.push(diary('d2', '2026-10-02', '다른 기기 글')); };
    await save(page); await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText(TAKEN); await expect(dateOf(page)).toHaveValue('2026-10-03');
    await expect(field(page)).toHaveText('고친 글'); expect(f.row('d3')).toMatchObject({journal_day: '2026-10-03', raw_text: '가을 산책 가상 기록'}); expect(f.row('d2').raw_text).toBe('다른 기기 글');
    await save(page); await expect(text(page)).toHaveText('고친 글'); await expectDiaryDay(page, '10월 3일 토요일');
    expect(f.row('d4')).toEqual(other); expect(f.row('d3')).toMatchObject({journal_day: '2026-10-03', raw_text: '고친 글'});
    expect(f.errors).toEqual([]);
  });

  test(`취소 ${width}: 날짜만 바꿔도 묻고, [취소]·뒤로가기로 닫으면 아무것도 바뀌지 않는다`, async ({page}) => {
    const f = await fixture(page, {width, height});
    await edit(page, '2026-10-03'); await dateOf(page).fill('2026-10-01');
    await ed(page).locator('.diary-actions [data-diary-editor-close]').click(); expect(await answerAsk(page, false)).toContain('저장하지 않고'); await expect(dateOf(page)).toHaveValue('2026-10-01');
    await ed(page).locator('.diary-actions [data-diary-editor-close]').click(); await answerAsk(page, true);
    await expect(ed(page)).toBeHidden(); await expectDiaryDay(page, '10월 3일 토요일');
    await page.locator('#diaryRoot [data-diary-edit]').click(); await expect(dateOf(page)).toHaveValue('2026-10-03'); await expect(field(page)).toBeVisible(); await dateOf(page).fill('2026-10-01');
    await page.goBack(); await answerAsk(page, true); await expect(ed(page)).toBeHidden();
    // 골랐다가 제 날짜로 돌아오면 바뀐 것이 없다(묻지 않음).
    await page.locator('#diaryRoot [data-diary-edit]').click(); await expect(field(page)).toBeVisible(); await dateOf(page).fill('2026-10-01'); await dateOf(page).fill('2026-10-03');
    await ed(page).locator('.diary-actions [data-diary-editor-close]').click(); await expect(ed(page)).toBeHidden();
    expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
  });

  test(`다른 기기 ${width}: 날짜만 바꾸면 그사이 고친 글·코멘트를 덮지 않고, 다른 기기가 옮긴 기록은 옛 날짜에 되살리지 않는다`, async ({page}) => {
    const f = await fixture(page, {width, height});
    await edit(page, '2026-10-03');
    Object.assign(f.row('d3'), {raw_text: '다른 기기에서 고친 글', doc: null, updated_at: f.stamp(), metadata: {...f.row('d3').metadata, photo_comments: {pa: '첫 사진 코멘트', pb: '다른 기기 코멘트'}}});
    await dateOf(page).fill('2026-10-01'); await save(page); await expect(text(page)).toHaveText('다른 기기에서 고친 글');
    expect(f.row('d3')).toMatchObject({journal_day: '2026-10-01', raw_text: '다른 기기에서 고친 글', metadata: {photo_comments: {pa: '첫 사진 코멘트', pb: '다른 기기 코멘트'}}});
    // 글을 고치는 사이 다른 기기가 이 기록을 5일로 옮기고 1일에 새로 썼다: 5일의 그 기록에 저장된다.
    await page.locator('#diaryRoot [data-diary-edit]').click(); await typeInto(page, field(page), '이어 고친 글');
    Object.assign(f.row('d3'), {journal_day: '2026-10-05', updated_at: f.stamp()}); f.rows.push(diary('d1', '2026-10-01', '1일 새 글'));
    await save(page); await expectDiaryDay(page, '10월 5일 월요일'); await expect(text(page)).toHaveText('이어 고친 글');
    expect(f.row('d1').raw_text).toBe('1일 새 글'); expect(f.row('d3')).toMatchObject({journal_day: '2026-10-05', raw_text: '이어 고친 글'});
    // 글이 다른 곳에서 바뀌었으면 날짜도 글도 쓰지 않는다.
    await page.locator('#diaryRoot [data-diary-edit]').click(); await typeInto(page, field(page), '늦은 글'); await dateOf(page).fill('2026-10-02');
    Object.assign(f.row('d3'), {raw_text: '먼저 고친 글', doc: null, updated_at: f.stamp()});
    await save(page); await expect(ed(page).locator('[data-diary-editor-status]')).toContainText('다른 곳에서 바뀌었어요'); await expect(field(page)).toHaveText('늦은 글');
    expect(f.row('d3')).toMatchObject({journal_day: '2026-10-05', raw_text: '먼저 고친 글'}); expect(f.errors).toEqual([]);
  });
}

for (const [width, height] of SIZES.slice(0, 2)) {
  test(`다른 달 ${width}: 그 달을 열어 보이고 사진 별표도 따라간다. [되돌리기]면 함께 돌아온다`, async ({page}) => {
    const f = await fixture(page, {width, height, stars: [{source: 'upload', item_key: 'pa', taken_day: '2026-10-03'}]});
    const starred = page.locator('#diaryRoot [data-diary-grid] .diary-grid-item[aria-label*="별표"]');
    await edit(page, '2026-10-03'); await dateOf(page).fill('2026-09-20'); await save(page);
    await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 9월'); await expectDiaryDay(page, '9월 20일 일요일'); await expect(text(page)).toContainText('가을 산책');
    await expect(starred).toHaveCount(1); expect(f.stars).toEqual([{source: 'upload', item_key: 'pa', taken_day: '2026-09-20'}]);
    await undo(page); await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월'); await expectDiaryDay(page, '10월 3일 토요일');
    await expect(starred).toHaveCount(1); expect(f.stars).toEqual([{source: 'upload', item_key: 'pa', taken_day: '2026-10-03'}]); expect(f.errors).toEqual([]);
  });

  test(`목록·홈 ${width}: 목록은 새 날짜 줄만, 홈 '오늘 한 일'은 옮긴 글을 놓는다. 뒤로·앞으로도 새 날짜`, async ({page}) => {
    const rows = [...seed(), diary('d6', '2026-10-06', '· 오늘 한 가상 일', {attachments: [photo('pt')]})], f = await fixture(page, {width, height, rows});
    const home = page.locator('#journalRoot'); await page.reload(); await expect(home).toContainText('오늘 하루 기록 1줄'); await expect(home.locator('[data-journal-photo]')).toHaveCount(1);
    await page.evaluate(() => { void window.KPTURouter.go('diary'); }); await page.locator('#diaryRoot [data-diary-view="list"]').click();
    const line = day => page.locator(`#diaryRoot [data-diary-lv-open="${day}"]`);
    await line('2026-10-06').click(); await page.locator('#diaryRoot [data-diary-edit]').click(); await expect(field(page)).toBeVisible(); await dateOf(page).fill('2026-10-05'); await save(page);
    await expectDiaryDay(page, '10월 5일 월요일'); await page.goBack(); await expect(line('2026-10-05')).toBeVisible(); await expect(line('2026-10-06')).toHaveCount(0);
    await page.goForward(); await expectDiaryDay(page, '10월 5일 월요일'); await page.goBack(); await expect(line('2026-10-05')).toBeVisible();
    await page.goBack(); await expect(page.locator('#homeView')).toBeVisible();
    await expect(home).toContainText('오늘 하루 기록 ›'); await expect(home.locator('[data-journal-photo]')).toHaveCount(0); expect(f.errors).toEqual([]);
  });

  test(`사진 올리는 중 ${width}: 올리는 동안 날짜 칸이 잠기고, 날짜를 고른 뒤 고른 사진은 [저장] 뒤에도 옮긴 기록에 붙는다`, async ({page}) => {
    const f = await fixture(page, {width, height}); let release; f.holdUpload = new Promise(done => { release = done; });
    await edit(page, '2026-10-04'); await dateOf(page).fill('2026-10-01');
    await ed(page).locator('[data-diary-input]').setInputFiles([{name: 'IMG_1.png', mimeType: 'image/png', buffer: PNG}]);
    await expect(dateOf(page)).toBeDisabled(); await expect(dateOf(page)).toHaveValue('2026-10-01');
    await ed(page).locator('[data-diary-pending-comment]').fill('늦게 온 사진'); await save(page); await expectDiaryDay(page, '10월 1일 목요일');
    // 사진이 아직 가는 사이 [되돌리기]: 사진과 코멘트는 돌아간 기록에 붙는다.
    await undo(page); await expectDiaryDay(page, '10월 4일 일요일'); release();
    await expect.poll(() => f.row('d4').metadata.photo_comments).toEqual({up1: '늦게 온 사진'});
    expect(f.row('d4')).toMatchObject({journal_day: '2026-10-04', raw_text: '글만 쓴 날', attachments: [photo('up1')]}); expect(f.on('2026-10-01')).toEqual([]);
    await expect(page.locator('#diaryRoot [data-diary-grid] .diary-grid-item')).toHaveCount(1); expect(f.errors).toEqual([]);
  });

  test(`쓰던 글 되찾기 ${width}: 고른 날짜도 이어지고, 그사이 옮긴 기록은 지금 날짜로 열린다`, async ({page}) => {
    const state = {}, f = await fixture(page, {width, height, beforeLoad: () => installDraftServer(page, state)});
    const hide = () => page.evaluate(() => { Object.defineProperty(document, 'visibilityState', {configurable: true, get: () => 'hidden'}); document.dispatchEvent(new Event('visibilitychange')); });
    const resume = async () => { await page.reload(); await page.locator('#noticeBar .kptu-notice-line[data-notice="input-draft"]:not([hidden])').getByRole('button', {name: '이어 쓰기'}).click(); await expect(field(page)).toBeVisible(); };
    await edit(page, '2026-10-03'); await typeInto(page, field(page), '쓰던 글'); await dateOf(page).fill('2026-10-01'); await hide();
    await expect.poll(() => state.live().map(r => [r.target, r.body.to])).toEqual([[ID('d3'), '2026-10-01']]);
    await resume(); await expect(field(page)).toHaveText('쓰던 글'); await expect(dateOf(page)).toHaveValue('2026-10-01'); expect(f.writes).toEqual([]);
    await hide(); await expect.poll(() => state.live().length).toBe(1);
    // 다른 기기에서 이 기록을 5일로 옮겼다: 3일에 새 기록이 되살아나지 않는다.
    Object.assign(f.row('d3'), {journal_day: '2026-10-05', updated_at: f.stamp()});
    await resume(); await expect(ed(page).locator('h3')).toHaveText('하루 기록 수정'); await expect(field(page)).toHaveText('쓰던 글'); await dateOf(page).fill('2026-10-05');
    await save(page); await expectDiaryDay(page, '10월 5일 월요일'); await expect.poll(() => state.live().length).toBe(0);
    expect(f.on('2026-10-03')).toEqual([]); expect(f.on('2026-10-05')).toHaveLength(1); expect(f.row('d3').raw_text).toBe('쓰던 글'); expect(f.errors).toEqual([]);
  });
}

test('방금 삭제한 날로 옮기면 미뤄 둔 삭제를 먼저 끝내고 옮긴다. 새로 쓰다 이어 연 기록의 날짜 칸은 잠긴다', async ({page}) => {
  const f = await fixture(page); await goDiary(page);
  await cell(page, '2026-10-04').click(); await page.locator('#diaryRoot [data-diary-detail] [data-diary-delete]').click();
  await cell(page, '2026-10-03').click(); await page.locator('#diaryRoot [data-diary-edit]').click(); await expect(field(page)).toBeVisible(); await dateOf(page).fill('2026-10-04'); await save(page);
  await expectDiaryDay(page, '10월 4일 일요일'); expect(f.on('2026-10-04').map(r => r.id)).toEqual([ID('d3')]); expect(f.row('d4')).toBeUndefined();
  await page.locator('#diaryRoot [data-diary-detail-close]').click(); await page.locator('#newDiaryBtn').click(); await typeInto(page, field(page), '새 글'); await dateOf(page).fill('2026-10-04');
  await expect(ed(page).locator('h3')).toHaveText('하루 기록 수정'); await expect(dateOf(page)).toBeDisabled(); expect(f.errors).toEqual([]);
});

test('돌아보기에 펼쳐 둔 날: 그날 하루 기록이 다른 날짜로 갔으면 돌아왔을 때 옛 글을 보이지 않는다', async ({page}) => {
  const day = '2026-12-13', state = {moved: false};
  await page.setViewportSize({width: 412, height: 915});
  await openReviewHome(page, {query: '?view=review&rp=week.2026-12-13'});
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes' && u.searchParams.get('journal_day') === `eq.${day}`, r => state.moved && r.request().method() === 'GET' ? r.fulfill({json: []}) : r.fallback());
  const panel = page.locator(`#reviewView [data-rr-day-panel="${day}"]`), head = panel.getByRole('heading', {name: '하루 기록', exact: true});
  await page.locator(`#reviewView [data-rr-day="${day}"]`).click(); await expect(head).toHaveCount(1); await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0);
  await goDiary(page); await expect(page.locator('#diaryView')).toBeVisible();
  state.moved = true; await page.evaluate(d => { window.dispatchEvent(new CustomEvent('kptu:day-lines-changed', {detail: {day: d, row: null, moved: true}})); }, day);
  await page.goBack(); await expect(panel).toBeVisible(); await expect(head).toHaveCount(0); await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0);
});
