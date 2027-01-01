// SEC-기능PIN잠금: 노트 화면 밖에서 노트 글을 보이는 자리도 노트 폴더 잠금을 따른다(이슈 5595).
// 휴지통 두 곳 · 저장한 글의 직접 쓴 글 · 습관 근력 운동 내용 · 돌아보기 · 노트 [댓글]의 비춘 기록. 판정은 feature-lock.js 한 곳, 글은 모두 가짜.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { noteViewOpen } from './helpers/note-view.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { noteTrash } from './helpers/note-trash.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { repeatServer, repeatTrack, gotoRepeatDetail } from './helpers/repeat-server.mjs';
import { habitNoteServer, habitNote } from './helpers/habit-note-server.mjs';
import { openKeep, sample } from './helpers/review-keep-server.mjs';
import { noteLock, unlockAt, relock, drawnSecret, LOCK_FOLDER } from './helpers/note-lock-server.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const U = (a, n) => `${a}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const AT = '2026-10-05T01:00:00Z', OPEN_FOLDER = U('1', 2);
const errorsOf = page => { const out = []; page.on('pageerror', e => out.push(e.message)); return out; };
const size = (page, width) => page.setViewportSize({ width, height: 900 });

async function trashBoot(page, width, opts) {
  await size(page, width);
  const errors = errorsOf(page), lock = await noteLock(page, opts);
  let trash;
  await openHome(page, { beforeLoad: async () => { await lock.install(); trash = await noteTrash(page, SB); } });
  trash.take({ id: U('d', 1), kind: 'note', title: '감춘 지운 노트', raw_text: '감춘 첫 글', attachments: [{}] }, 2);
  trash.take({ id: U('d', 2), kind: 'basket', title: '', raw_text: '가상 지운 할 말' });
  return { errors, trash };
}
for (const width of [412, 1280]) test(`노트 휴지통 ${width}: 잠긴 동안 제목·첫 글 대신 '잠김', 되살리기·영구 삭제·비우기 없음 — 풀면 그대로`, async ({ page }) => {
  const s = await trashBoot(page, width);
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await page.locator(width < 761 ? '#noteRows [data-nx-trash-item]' : '[data-nx-tree] [data-nx-trash-item]').click();
  const box = page.locator('[data-nx-trash]'), locked = box.locator('[data-tr-locked]');
  await expect(locked).toHaveCount(1);
  await expect(locked).toContainText('잠김');
  await expect(box.locator('[data-tr-restore],[data-tr-purge],[data-nxt-empty-all]')).toHaveCount(0);
  expect(await drawnSecret(page)).toEqual([]);
  await unlockAt(page, locked);
  await expect(box.locator('[data-tr-row]')).toContainText('감춘 지운 노트');
  await expect(box.locator('[data-tr-restore]')).toHaveCount(1);
  await relock(page);
  await expect(locked).toHaveCount(1);
  await expect(box).not.toContainText('감춘');
  expect(s.trash.purged).toEqual([]);
  expect(s.errors).toEqual([]);
});

for (const width of [412, 1280]) test(`노트 휴지통 ${width}, 서버가 폴더를 줄 때: 잠근 폴더의 지운 노트만 '잠김', 비우기는 보이는 줄만`, async ({ page }) => {
  const s = await trashBoot(page, width);
  s.trash.folders = true;
  s.trash.trash.find(n => n.id === U('d', 1)).metadata = { folder_id: LOCK_FOLDER, folder: 'x' };
  s.trash.take({ id: U('d', 3), kind: 'note', title: '가상 열린 폴더의 지운 노트', raw_text: '', metadata: { folder_id: OPEN_FOLDER, folder: 'y' } });
  s.trash.take({ id: U('d', 4), kind: 'note', title: '가상 폴더 없는 지운 노트', raw_text: '', metadata: {} });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await page.locator(width < 761 ? '#noteRows [data-nx-trash-item]' : '[data-nx-tree] [data-nx-trash-item]').click();
  const box = page.locator('[data-nx-trash]');
  await expect(box.locator('[data-tr-locked]')).toHaveCount(1);
  await expect(box.locator('[data-tr-row]')).toHaveCount(2);
  await expect(box).toContainText('가상 열린 폴더의 지운 노트');
  expect(await drawnSecret(page)).toEqual([]);
  await box.locator('[data-nxt-empty-all]').click();
  await expect(page.locator('.kptu-ask')).toContainText('노트 2개를');
  await answerAsk(page, true);
  await expect(box.locator('[data-tr-row]')).toHaveCount(0);
  await expect(box.locator('[data-tr-locked]')).toHaveCount(1);
  expect(s.trash.purged.sort()).toEqual([U('d', 3), U('d', 4)]);
  expect(s.errors).toEqual([]);
});

test('사업 관리 휴지통: 잠긴 동안 노트 줄만 \'잠김\', 잊지 말기 줄은 그대로', async ({ page }) => {
  const s = await trashBoot(page, 1280);
  await page.evaluate(() => window.KPTUAreaWindow.open());
  await page.locator('#ps3ArchiveBtn').click();
  await page.locator('[data-ps3-archive-tab="trash"]').click();
  const list = page.locator('#ps3ArchiveList'), locked = list.locator('[data-ps3-trash-locked]');
  await expect(list.locator('[data-ps3-trash-row]')).toHaveText(/가상 지운 할 말/);
  await expect(locked).toHaveCount(1);
  await expect(locked).not.toContainText(/첨부|연결/);
  const gap = loc => loc.evaluate(el => { const line = el.closest('.ps3-restore-line').getBoundingClientRect(), b = el.getBoundingClientRect(); return Math.round(line.right - b.right); });
  expect(await gap(locked.locator('.lk-open'))).toBeGreaterThanOrEqual(12); // 줄 끝 단추 여백(다른 줄과 같은 .ps3-prow-restore)
  expect(await list.locator('.ps3-restore-line').nth(1).evaluate(el => getComputedStyle(el).borderTopWidth)).not.toBe('0px'); // 구분선은 줄 전체 폭
  expect(await drawnSecret(page)).toEqual([]);
  await unlockAt(page, locked);
  await expect(list).toContainText('감춘 지운 노트');
  await relock(page);
  await expect(locked).toHaveCount(1);
  await expect(list).not.toContainText('감춘');
  expect(s.errors).toEqual([]);
});

// 저장한 글: 잠긴 노트 하나, 열린 폴더 노트 하나, 주소 글 하나.
const LOCKED_NOTE = U('c', 1), OPEN_NOTE = U('c', 2), LOCKED_ROW = U('a', 1), OPEN_ROW = U('a', 2), WEB_ROW = U('a', 3);
async function readingBoot(page, width, opts) {
  await size(page, width);
  const errors = errorsOf(page), lock = await noteLock(page, opts);
  const note = (id, title, folder_id) => ({ id, kind: 'note', title, raw_text: `${title} 본문`, doc: null, attachments: [], metadata: { folder_id, folder: 'x' }, updated_at: AT });
  const notes = [note(LOCKED_NOTE, '감춘 직접 쓴 글', LOCK_FOLDER), note(OPEN_NOTE, '가상 열린 직접 쓴 글', OPEN_FOLDER)];
  const base = { site: null, url: null, title: null, read_at: AT, body_state: 'ok', body_at: AT, business_area_id: null, updated_at: AT, origin: 'note', note_id: null, body: null };
  const rows = [{ ...base, id: LOCKED_ROW, note_id: LOCKED_NOTE, saved_at: '2026-10-05T03:00:00Z' }, { ...base, id: OPEN_ROW, note_id: OPEN_NOTE, saved_at: '2026-10-05T02:00:00Z' },
    { ...base, id: WEB_ROW, origin: 'direct', url: 'https://example.com/a', title: '가상 기사', site: 'example.com', body: '가상 기사 본문', saved_at: '2026-10-05T01:00:00Z' }];
  await openHome(page, { beforeLoad: async () => {
    await lock.install();
    await opts?.also?.();
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_reading_items', r => {
      const q = new URL(r.request().url()).searchParams, sel = q.get('select') || '', id = (q.get('id') || '').replace(/^eq\./, '');
      const shape = x => { const n = notes.find(y => y.id === x.note_id); return { ...x, note: !n ? null : sel.includes('metadata,') ? n : { title: n.title, raw_text: n.raw_text, folder_id: n.metadata.folder_id, folder: 'x' } }; };
      return r.fulfill({ json: rows.filter(x => !id || x.id === id).map(shape) });
    });
  } });
  await page.evaluate(() => window.KPTURouter.go('reading'));
  await expect(page.locator(`#readingView [data-rd-open="${WEB_ROW}"]`)).toBeVisible();
  return { errors, list: page.locator('#readingView [data-rd-list]'), detail: page.locator('#readingView [data-rd-detail]') };
}
for (const width of [412, 1280]) test(`저장한 글 ${width}: 잠근 폴더의 직접 쓴 글은 목록·찾기·열린 글에서 가려지고 누르면 그 자리에서 푼다`, async ({ page }) => {
  const s = await readingBoot(page, width), row = s.list.locator(`[data-rd-open="${LOCKED_ROW}"]`);
  await expect(row.locator('.rd-nm')).toHaveText('잠김');
  await expect(row.locator('[data-rd-more]')).toHaveCount(0);
  if (width > 1000) await expect(s.detail).toContainText('가상 열린 직접 쓴 글'); // 저절로 여는 맨 위 글은 잠기지 않은 첫 글
  await page.evaluate(id => window.KPTUReading.open(id), LOCKED_ROW);
  await expect(page.locator('dialog.lk-here')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(s.detail).not.toContainText('감춘');
  expect(await drawnSecret(page)).toEqual([]);

  await unlockAt(page, row);
  await expect(row.locator('.rd-nm')).toHaveText('감춘 직접 쓴 글');
  await row.click();
  await expect(s.detail).toContainText('감춘 직접 쓴 글 본문');
  await relock(page);
  await expect(s.detail).not.toContainText('감춘');
  await expect(s.list).toBeVisible();
  await expect(row.locator('.rd-nm')).toHaveText('잠김');
  expect(s.errors).toEqual([]);
});
// 고치던 댓글: 잠겨서 글이 닫혀도, 풀고 다시 열면 고치기 칸과 쓰던 글이 돌아온다(새 댓글 초안과 같은 화면 메모리 — 저절로 저장하지 않음).
for (const width of [412, 1280]) test(`저장한 글 ${width}: 댓글을 고치던 중 잠겨도 풀고 다시 열면 쓰던 글이 남아 있다`, async ({ page }) => {
  const memo = (n, ref, body) => ({ id: U('9', n), workspace_id: 'w', target_type: 'reading', target_id: ref, target_title: '가상', body, quote: null, kind: null, created_at: AT, updated_at: AT });
  let memos;
  const s = await readingBoot(page, width, { also: async () => { memos = await routeMemos(page, { memos: [memo(1, LOCKED_ROW, '감춘 옛 댓글'), memo(2, OPEN_ROW, '가상 다른 글 댓글')] }); } }), row = id => s.list.locator(`[data-rd-open="${id}"]`), field = s.detail.locator('[data-cm-edit-text]');
  const edit = async n => { await s.detail.locator(`[data-cm-row="${U('9', n)}"]`).click({ button: 'right' }); await page.locator('#rowMenu').getByText('댓글 수정', { exact: true }).click(); await expect(field).toBeVisible(); };
  const back = async id => { if (width < 761) await s.detail.locator('[data-rd-back]').click(); await row(id).click(); };
  await unlockAt(page, row(LOCKED_ROW));
  await row(LOCKED_ROW).click();
  await edit(1);
  await field.fill('감춘 고치던 댓글');
  await relock(page);
  await expect(s.detail).not.toContainText('감춘');
  await expect(field).toHaveCount(0);
  await unlockAt(page, row(LOCKED_ROW));
  await row(LOCKED_ROW).click();
  await expect(field).toHaveValue('감춘 고치던 댓글');
  await expect(field).not.toBeFocused(); // 글을 열 때 폰 자판이 뜨지 않게
  expect(memos.patches).toEqual([]);
  // 다른 글로 갔다 와도 글마다 따로 남고, 바꾼 글자가 없는 고치기 칸은 남지 않는다.
  await back(OPEN_ROW);
  await expect(s.detail).toContainText('가상 다른 글 댓글');
  await expect(field).toHaveCount(0);
  await edit(2);
  await back(LOCKED_ROW);
  await expect(field).toHaveValue('감춘 고치던 댓글');
  await s.detail.locator('[data-cm-edit-save]').click();
  await expect(field).toHaveCount(0);
  await expect(s.detail).toContainText('감춘 고치던 댓글');
  expect(memos.patches.map(p => p.id)).toEqual([U('9', 1)]);
  await back(OPEN_ROW);
  await expect(s.detail).toContainText('가상 다른 글 댓글');
  await expect(field).toHaveCount(0);
  // 저장했거나 취소한 것은 다시 나오지 않는다.
  await edit(2);
  await field.fill('가상 버릴 글');
  await s.detail.locator('[data-cm-edit-cancel]').click();
  await back(LOCKED_ROW);
  await expect(field).toHaveCount(0);
  await back(OPEN_ROW);
  await expect(s.detail).toContainText('가상 다른 글 댓글');
  await expect(field).toHaveCount(0);
  expect(s.errors).toEqual([]);
});
test('저장한 글: 찾기에도 잠긴 글은 걸리지 않는다(\'잠김\'을 쳐도)', async ({ page }) => {
  const s = await readingBoot(page, 1280), find = page.locator('#globalSearchInput, [data-screen-find] input').filter({ visible: true }).first();
  for (const word of ['감춘', '잠김']) {
    await find.fill(word);
    await expect(s.list.locator('.rd-row')).toHaveCount(0);
  }
  await find.fill('가상');
  await expect(s.list.locator('.rd-row')).toHaveCount(2);
});

const HABIT_DAY = '2026-10-05';
async function habitBoot(page, width, opts) {
  await size(page, width);
  const errors = errorsOf(page), lock = await noteLock(page, opts);
  const srv = repeatServer(page, { tracks: [repeatTrack('s', '가상 근력', { shape: 'sets', cadence: 'weekly_n', per_week: 3 })], checks: [{ track_id: 's', day: HABIT_DAY }], entries: [] });
  const hn = habitNoteServer(page, [habitNote(U('b', 1), 's', HABIT_DAY, '감춘 운동 첫 줄', { metadata: { habit: { track: 's', day: HABIT_DAY }, folder_id: LOCK_FOLDER, folder: 'x' } }),
    habitNote(U('b', 2), 's', '2026-10-03', '가상 열린 운동')]);
  await openHome(page, { repeatLine: true, beforeLoad: async () => { await lock.install(); await srv.install(); await hn.install(); } });
  await page.locator('#journalRoot [data-repeat-open]').click();
  const item = await gotoRepeatDetail(page.locator('#repeatSheet[open], #repeatPanel'), 's');
  return { errors, hn, item };
}
test('습관 근력 운동: 잠긴 내용은 줄이 사라지지 않고 \'잠김\', 눌러도 새 노트를 만들지 않는다 — 풀면 열리고 다시 잠기면 창이 닫힌다', async ({ page }) => {
  const s = await habitBoot(page, 412), row = s.item.locator(`[data-hv-note="${HABIT_DAY}"]`);
  await expect(row).toContainText('잠김');
  await expect(s.item.locator('[data-hv-note="2026-10-03"]')).toContainText('가상 열린 운동');
  await expect(s.item.locator(`[data-hv-paint="${HABIT_DAY}"]`)).toHaveAttribute('data-noted', '');
  await s.item.locator(`[data-hv-paint="${HABIT_DAY}"]`).click(); // 달력 칸으로 열어도 같은 PIN 창
  await expect(page.locator('dialog.lk-here')).toBeVisible();
  await expect(page.locator('#edWindow')).toHaveCount(0);
  await page.keyboard.press('Escape');
  expect(await drawnSecret(page)).toEqual([]);
  await unlockAt(page, row);
  await expect(row).toContainText('감춘 운동 첫 줄');
  await row.click();
  await expect(page.locator('#edWindow .ed-input')).toContainText('감춘 운동 첫 줄');
  await relock(page);
  await expect(page.locator('#edWindow')).toHaveCount(0);
  await expect(row).toContainText('잠김');
  expect(s.hn.calls.filter(c => c.m === 'POST')).toEqual([]);
  expect(s.errors).toEqual([]);
});

// 바깥을 누르면 닫히는 창 위의 PIN 창: 숫자·[취소]·어두운 곳을 마우스로 눌러도 아래 창은 그대로(lock-pad.js shieldEvents 한 곳).
test('PC 1280 홈 습관 창: 잠긴 내용의 PIN을 마우스로 넣어도 습관 창이 닫히지 않는다', async ({ page }) => {
  const s = await habitBoot(page, 1280), panel = page.locator('#repeatPanel'), pin = page.locator('dialog.lk-here'), row = s.item.locator(`[data-hv-note="${HABIT_DAY}"]`);
  await expect(row).toContainText('잠김');
  await row.click();
  await pin.locator('[data-lk-key="1"]').click();
  await expect(pin.locator('.lk-dot.on')).toHaveCount(1);
  await expect(panel).toBeVisible();
  await pin.locator('[data-lk-cancel]').click();
  await expect(pin).toHaveCount(0);
  await expect(panel).toBeVisible();
  await row.click();
  await expect(pin).toBeVisible();
  await page.mouse.click(5, 450); // 창 밖 어두운 곳 = PIN 창만 닫힘
  await expect(pin).toHaveCount(0);
  await expect(panel).toBeVisible();
  await unlockAt(page, row);
  await expect(panel).toBeVisible();
  await expect(row).toContainText('감춘 운동 첫 줄');
  await page.mouse.click(5, 450); // 습관 창의 바깥 누름은 전처럼 닫는다
  await expect(panel).toHaveCount(0);
  expect(s.errors).toEqual([]);
});

test('돌아보기: 잠근 폴더의 것은 모음 표지·보고서가 \'잠김\', 풀면 그 자리에 열리고 다시 잠기면 가려진다', async ({ page }) => {
  await size(page, 1280);
  const lock = await noteLock(page);
  const notes = sample(), hide = notes.find(n => n.metadata.review.kind === 'month' && n.metadata.review.from === '2026-11-01');
  hide.metadata.folder_id = LOCK_FOLDER; hide.metadata.folder = 'x';
  hide.metadata.review_kept.head = '감춘 표지 제목'; hide.metadata.review.report.edits.title = '감춘 표지 제목';
  const { seen, state } = await openKeep(page, { notes, install: lock.install });
  const view = page.locator('#reviewView'), tile = view.locator('[data-rk-open="month.2026-11-01"]');
  await tile.waitFor();
  await expect(tile.locator('.rk-ti')).toHaveText('잠김');
  await expect(tile.locator('.rk-pic,.rk-su,.rk-st')).toHaveCount(0);
  await expect(view.locator('[data-rk-open="week.2026-11-22"] .rk-ti')).toHaveText('네 사람의 새벽');
  // 보고서를 바로 열어도 이름 줄과 '잠김 [풀기]'뿐
  await view.locator('[data-rk-open="week.2026-11-22"]').click();
  const open = view.locator('.rk-mag:not([aria-busy])');
  await open.waitFor();
  await page.keyboard.press('ArrowRight');
  const locked = view.locator('[data-note-locked]');
  await expect(locked).toBeVisible();
  await expect(view.locator('[data-rr-name]')).toHaveText('2026년 11월');
  expect(await drawnSecret(page)).toEqual([]);
  await unlockAt(page, locked.locator('.lk-open'));
  await open.waitFor();
  await expect(open).toContainText('감춘 표지 제목');
  await relock(page);
  await expect(locked).toBeVisible();
  await expect(view).not.toContainText('감춘');
  expect(state.notes).toHaveLength(notes.length);
  expect(seen.errors).toEqual([]);
});

test('노트 [댓글]: 노트로 비춘 사업 보고의 댓글은 그 노트가 잠긴 동안 \'잠김\', 다른 보고의 댓글은 그대로', async ({ page }) => {
  await size(page, 1280);
  const errors = errorsOf(page), lock = await noteLock(page), R1 = U('5', 1), R2 = U('5', 2);
  await openHome(page, { beforeLoad: async () => { await lock.install(); } });
  const memo = (n, ref, body) => ({ id: U('9', n), workspace_id: 'w', target_type: 'meeting', target_id: ref, target_title: `${body} 제목`, body, quote: null, kind: null, created_at: AT, updated_at: AT });
  await routeMemos(page, { memos: [memo(1, R1, '감춘 보고 댓글'), memo(2, R2, '가상 열린 보고 댓글')] });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes' && u.searchParams.has('record_ref'), r => r.fulfill({ json: [{ record_ref: R1, folder_id: LOCK_FOLDER, folder: 'x' }, { record_ref: R2, folder_id: OPEN_FOLDER, folder: 'y' }] }));
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await noteViewOpen(page, 'comment');
  const lines = page.locator('#noteRows [data-memo-line]');
  await expect(lines).toHaveCount(2);
  await expect(lines.filter({ hasText: '가상 열린 보고 댓글' })).toHaveCount(1);
  const locked = lines.filter({ hasText: '잠김' });
  await expect(locked).toHaveCount(1);
  expect(await drawnSecret(page)).toEqual([]);
  await unlockAt(page, locked.locator('.nh-open'));
  await expect(lines.filter({ hasText: '감춘 보고 댓글' })).toHaveCount(1);
  await relock(page);
  await expect(page.locator('#noteRows')).not.toContainText('감춘');
  expect(errors).toEqual([]);
});

test('잠금을 쓰지 않는 사람: 휴지통·저장한 글·운동 내용이 그대로 보인다', async ({ page, browser }) => {
  const s = await readingBoot(page, 1280, { locked: false });
  await expect(s.list.locator(`[data-rd-open="${LOCKED_ROW}"] .rd-nm`)).toHaveText('감춘 직접 쓴 글');
  await expect(s.detail).toContainText('감춘 직접 쓴 글 본문');
  const two = await browser.newPage(), h = await habitBoot(two, 412, { locked: false });
  await expect(h.item.locator(`[data-hv-note="${HABIT_DAY}"]`)).toContainText('감춘 운동 첫 줄');
  await expect(two.locator('[data-lock-here]')).toHaveCount(0);
  await two.close();
});
