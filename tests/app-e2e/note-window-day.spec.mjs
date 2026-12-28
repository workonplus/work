// NOTE-새노트날짜(2026-12-27 사용자 요청): 새 노트 창의 '노트 날짜' 칸. 처음은 오늘, 고른 날은 저장할 때 함께(occurred_at), 먼저 저장된 노트는 저장할 때 맞춘다.
// 쓰던 글로 맡겨 두었다 이어 써도 날짜가 남고, 기존 노트에 더하는 창·수정 창에는 없다. 폰은 제목 한 줄 + 폴더·날짜 한 줄. 이름·글은 모두 지어낸 것.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installDraftServer} from './helpers/input-draft-server.mjs';
test.use({hasTouch: true});
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const LONG = '아주 긴 이름의 업무 폴더', F1 = 'a7100000-0000-4000-8000-0000000000f1';
const day = '#edWindow [data-edw-day]', NEW = '#edWindow .ed-window-body .ProseMirror';
const dayKey = at => new Date(Date.parse(at) + 9 * 3600000).toISOString().slice(0, 10);
const TODAY = '2026-10-06', NOW = Date.parse('2026-10-06T03:00:00Z'); // 시험 화면의 시계(home-entry.mjs)가 서 있는 날
async function boot(page, width, drafts = null) {
  await page.setViewportSize({width, height: 860});
  const f = {rows: [], posts: [], patches: [], errors: []}; let n = 0;
  page.on('pageerror', e => f.errors.push(e.message));
  await openHome(page, drafts ? {beforeLoad: () => installDraftServer(page, drafts)} : {});
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, now = () => new Date(NOW + n++ * 1000).toISOString();
    const pick = x => (!q.get('id') || 'eq.' + x.id === q.get('id')) && (!q.get('updated_at') || 'eq.' + x.updated_at === q.get('updated_at'));
    if (req.method() === 'GET') return r.fulfill({json: structuredClone(f.rows.filter(pick))});
    const body = req.postDataJSON();
    if (req.method() === 'POST') { const at = now(), row = {id: `a7100000-0000-4000-8000-00000000000${n}`, kind: 'note', occurred_at: at, created_at: at, updated_at: at, attachments: [], metadata: {}, doc: null, parent_note_id: null, ...body}; f.posts.push(body); f.rows.push(row); return r.fulfill({status: 201, json: [structuredClone(row)]}); }
    f.patches.push(body); const hit = f.rows.filter(pick); for (const x of hit) Object.assign(x, body); return r.fulfill({json: structuredClone(hit)});
  });
  return f;
}
// 어느 화면에서 열든 같은 창 함수 하나(note-window.js). 폴더 단추는 긴 이름으로.
const open = (page, extra = {}) => page.evaluate(async ([label, id, extra]) => {
  (await import('/app/note-window.js')).openNoteWindow({title: '새 노트', noteFolder: {label: () => label, get: () => id, open() {}}, ...extra, onClose: r => { window.closedWith = r; }});
}, [LONG, F1, extra]);
const type = async (page, text) => { await expect(page.locator(NEW)).toBeVisible(); await page.locator(NEW).click(); await page.keyboard.type(text); };
const save = async page => { await page.locator('#edWindow [data-edw-save]').click(); await expect(page.locator('#edWindow')).toHaveCount(0); };

for (const width of [1280, 412, 344]) test(`오늘 날짜로 열리고 그대로 저장하면 만든 때가 노트 날짜, 고르면 그 날로 저장 (${width})`, async ({page}) => {
  const f = await boot(page, width);
  await open(page);
  await expect(page.locator(day)).toHaveValue(TODAY);
  await expect(page.locator(day)).toHaveAccessibleName('노트 날짜');
  const box = page.locator('#edWindow .edw-day .date-field');
  await expect(box).toHaveAttribute('data-date-text', /^\d{1,2}\.\d{1,2} \(.\)$/);
  // 제목 칸은 줄의 절반 넘게, 폴더·날짜는 창 안에 다 보이고 서로 겹치지 않는다.
  const [row, title, folder, date] = await Promise.all(['.edw-title-row', '[data-edw-title]', '[data-edw-folder]', '.edw-day'].map(s => page.locator('#edWindow ' + s).boundingBox()));
  expect(title.width).toBeGreaterThanOrEqual(row.width / 2);
  expect(date.x).toBeGreaterThanOrEqual(folder.x + folder.width);
  expect(date.x + date.width).toBeLessThanOrEqual(width);
  expect(row.height).toBeLessThanOrEqual(width < 601 ? 84 : 46);
  await type(page, '오늘 쓴 글'); await save(page);
  expect(f.posts[0]).not.toHaveProperty('occurred_at');
  await open(page);
  await page.locator(day).fill('2026-03-05');
  await expect(box).toHaveAttribute('data-date-text', /3\.5 \(목\)$/);
  await type(page, '지난 날 글'); await save(page);
  expect(dayKey(f.posts[1].occurred_at)).toBe('2026-03-05');
  expect(f.patches.filter(b => 'occurred_at' in b)).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('하위 노트를 만들며 먼저 저장된 노트는 그 뒤 고른 날짜로 맞춘다 (412)', async ({page}) => {
  const f = await boot(page, 412);
  await open(page); await type(page, '쓰던 글');
  await page.locator('#edWindow .ed-tools [data-ed-cmd="gInsert"]').click();
  await page.locator('#edWindow [data-ed-panel="gInsert"] [data-ed-cmd="subnote"]').click();
  await expect(page.locator('#edWindow .ed-subnote')).toHaveCount(1);
  expect(f.posts[0]).not.toHaveProperty('occurred_at');
  await page.locator(day).fill('2026-03-05'); await save(page);
  expect(dayKey(f.rows[0].occurred_at)).toBe('2026-03-05');
  expect(f.rows[0].raw_text).toContain('쓰던 글');
  expect(dayKey(f.rows[1].occurred_at)).toBe(TODAY);
  expect(f.errors).toEqual([]);
});

test('먼저 저장된 노트라도 날짜를 만지지 않았으면 날짜를 고쳐 쓰지 않는다(서버 날과 화면 날이 달라도) (412)', async ({page}) => {
  const f = await boot(page, 412);
  await open(page); await type(page, '쓰던 글');
  await page.locator('#edWindow .ed-tools [data-ed-cmd="gInsert"]').click();
  await page.locator('#edWindow [data-ed-panel="gInsert"] [data-ed-cmd="subnote"]').click();
  await expect(page.locator('#edWindow .ed-subnote')).toHaveCount(1);
  f.rows[0].occurred_at = '2026-10-07T03:00:00Z';
  await save(page);
  expect(f.patches.filter(b => 'occurred_at' in b)).toEqual([]);
  expect(f.errors).toEqual([]);
});

test('쓰던 글로 맡겨 두었다 이어 써도 고른 날짜가 남는다', async ({page}) => {
  const state = {}, listed = page.waitForResponse(r => r.url().includes('/rpc/app_input_draft_list'));
  const f = await boot(page, 412, state); await listed;
  await page.locator('#appView>.app-topline [data-quick-add]').evaluate(b => b.click());
  await page.locator('#toplineAddMenu [data-topline-add="note"]').evaluate(b => b.click());
  await type(page, '맡길 글');
  const kept = page.waitForResponse(r => r.url().includes('/rpc/app_input_draft_save') && r.request().postDataJSON()?.p_body?.day === '2026-03-05');
  await page.locator(day).fill('2026-03-05'); await kept;
  await page.reload(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  await page.locator('#noticeBar').getByRole('button', {name: '이어 쓰기'}).click();
  await expect(page.locator(NEW)).toContainText('맡길 글');
  await expect(page.locator(day)).toHaveValue('2026-03-05');
  await page.locator('#edWindow [data-edw-save]').click();
  await expect.poll(() => f.posts.length).toBe(1);
  expect(dayKey(f.posts[0].occurred_at)).toBe('2026-03-05');
});

test('기존 노트에 더하는 창에는 날짜 칸이 없다', async ({page}) => {
  await boot(page, 1280);
  await page.evaluate(() => { // 걸기만 한다: 창이 열리며 주소 기록을 쓰는 약속을 붙잡고 있으면 CI 브라우저가 이 호출을 끊는다(#3383)
    const button = document.createElement('button'), info = document.createElement('span'), tail = document.createElement('div');
    void import('/app/note-window.js').then(m => m.openNoteWindow({title: '노트에 저장', target: {button, info, tail, get: () => ({kind: 'new'}), isNew: () => true, watch() {}, close() {}}}));
  });
  await expect(page.locator(NEW)).toBeVisible(); await expect(page.locator(day)).toHaveCount(0);
});
test('수정 창에는 날짜 칸이 없다', async ({page}) => {
  await boot(page, 1280);
  await page.evaluate(() => { void import('/app/note-window.js').then(m => m.openNoteEditWindow({value: null, title: '가', save: async () => ({ok: true})})); });
  await expect(page.locator(NEW)).toBeVisible(); await expect(page.locator(day)).toHaveCount(0);
});
