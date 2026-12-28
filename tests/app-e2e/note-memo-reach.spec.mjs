import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { noteViewOpen } from './helpers/note-view.mjs';

// NMR1(2026-12-20 사용자 요청 "노트에 저장한 글처럼 댓글 달 수 있게"): 메모 칸은 전부터 있었지만 긴 노트에서는 화면 열몇 개 아래였다.
// - 노트 머리(수정 중에는 아래 저장 줄)의 [메모] 아이콘 + 개수. 누르면 폰·폴드는 아래 판, PC는 작은 칸에서 바로 쓴다. 읽던 자리는 그대로.
// - 새 칸이 아니라 맨 아래 메모 칸 하나를 옮겨 붙인 것 — 닫으면 제자리에 같은 목록·쓰던 글.
// 이름·글은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const LONG = 'f1000000-0000-4000-8000-000000000001', EMPTY = 'f1000000-0000-4000-8000-000000000002', OTHER = 'f1000000-0000-4000-8000-000000000003';
const SENT = '여기는 고를 가상 문장입니다';
const body = Array.from({ length: 260 }, (_, i) => (i === 40 ? `${SENT}.` : `가상 문단 ${i + 1}. 바다와 산을 걸은 이야기를 적는다.`)).join('\n\n');
const memoRow = (i, target = LONG) => ({ id: `f3000000-0000-4000-8000-${String(i).padStart(12, '0')}`, workspace_id: 'w', target_type: 'note', target_id: target, target_title: '긴 가상 노트', body: `가상 메모 ${i}`, quote: null, kind: null, created_at: `2026-11-01T00:${String(i).padStart(2, '0')}:00Z`, updated_at: `2026-11-01T00:${String(i).padStart(2, '0')}:00Z` });

async function fixture(page, width, { memos = [], dark = false } = {}) {
  await page.setViewportSize({ width, height: width > 900 ? 800 : 900 });
  if (dark) await page.emulateMedia({ colorScheme: 'dark' });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const row = (id, title, raw_text, at) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, tags: [] });
  const notes = [row(LONG, '긴 가상 노트', body, '2026-10-16T01:00:00Z'), row(EMPTY, '빈 가상 노트', '', '2026-10-15T01:00:00Z'), row(OTHER, '다른 가상 노트', '짧은 글', '2026-10-14T01:00:00Z')];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams;
    if (r.request().method() !== 'GET') return r.fulfill({ status: 500, json: {} });
    return r.fulfill({ json: notes.filter(x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'))).slice(Number(q.get('offset') || 0)) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [] }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => r.fulfill({ json: [] }));
  const marks = [];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_highlights', r => {
    if (r.request().method() === 'GET') return r.fulfill({ json: marks });
    if (r.request().method() === 'POST') { const m = { id: `f4000000-0000-4000-8000-00000000000${marks.length + 1}`, created_at: '2026-11-25T02:00:00Z', ...r.request().postDataJSON() }; marks.push(m); return r.fulfill({ status: 201, json: [m] }); }
    return r.fulfill({ json: [] });
  });
  const server = await routeMemos(page, { memos });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  return { errors, server, marks };
}
const openNote = async (page, id) => { await page.locator(`[data-note-row="${id}"]`).first().click(); await expect(page.locator('[data-note-detail] [data-note-head-main]')).toBeVisible(); };
const icon = page => page.locator('[data-note-detail] [data-note-memo]:visible');
const sheet = page => page.locator('#noteMemoSheet');
const y = page => page.evaluate(() => Math.round(window.scrollY));
const foot = page => page.locator('[data-note-detail] [data-note-comments]');

// 판 안의 칸에 커서를 둔 바로 다음(화면을 다시 그리기 전)에 닫으면, 늦게 도는 '칸이 보이게 하기'가 맨 아래로 돌아간 칸을 따라 읽던 자리를 옮겼다(12/29).
test('NMR1 412: 메모 칸을 누르자마자 닫아도 읽던 자리 그대로', async ({ page }) => {
  const { errors } = await fixture(page, 412);
  await openNote(page, LONG);
  await page.evaluate(() => window.scrollTo(0, 4000));
  await expect(page.locator('[data-note-detail] .basket-detail-head')).toHaveAttribute('data-peek', 'off');
  await page.evaluate(() => window.scrollTo(0, 3900));
  await expect(page.locator('[data-note-detail] .basket-detail-head')).toHaveAttribute('data-peek', 'on'); // 머리 줄이 나온 뒤에 누른다(숨은 단추를 누르면 시험 도구가 화면을 옮긴다)
  const at = await y(page);
  await icon(page).click();
  await expect(sheet(page).locator('[data-cm-text]')).toBeFocused();
  // 느린 기기처럼 다음 그리기를 닫은 뒤로 미룬다.
  await page.evaluate(() => { const real = window.requestAnimationFrame.bind(window), held = []; window.requestAnimationFrame = f => held.push(f); const ta = document.querySelector('#noteMemoSheet [data-cm-text]'); ta.blur(); ta.focus({ preventScroll: true }); window.requestAnimationFrame = real; window.__heldFrames = held; });
  await page.goBack();
  await expect(sheet(page)).toHaveCount(0);
  await expect(foot(page).locator('[data-cm-text]')).toHaveCount(1);
  expect(await page.evaluate(() => { const n = window.__heldFrames.length; window.__heldFrames.forEach(f => f(performance.now())); return n; })).toBeGreaterThan(0);
  expect(await y(page)).toBe(at);
  expect(errors).toEqual([]);
});

for (const width of [412, 720, 1280]) {
  test(`NMR1 긴 노트: 읽던 자리에서 [메모] 한 번 → 바로 쓰고 남기기, 닫으면 그 자리·맨 아래 칸도 같은 목록 (${width})`, async ({ page }) => {
    const { errors, server } = await fixture(page, width);
    await openNote(page, LONG);
    // 열자마자 보이고, 폰 머리 줄이 스스로 숨는 시간(0.9초)이 지나도 그대로다(열면서 글이 밀려 올라가지 않음).
    await page.waitForTimeout(1200);
    await expect(icon(page)).toBeInViewport({ ratio: 1 });
    await expect(page.locator('[data-note-detail] .basket-detail-head')).toHaveCSS('opacity', '1');
    await expect(icon(page)).toHaveAttribute('aria-label', '메모');
    await expect(icon(page).locator('.note-memo-n')).toHaveCount(0); // 0이면 아이콘만
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(8000);
    // 글 가운데까지 읽다가: 폰 머리 줄은 위로 조금 밀면 나오고(NOTE-머리줄잠깐), 폴드 두 칸·PC는 늘 붙어 있다.
    const head = page.locator('[data-note-detail] .basket-detail-head');
    await page.evaluate(() => window.scrollTo(0, 4000));
    if (width === 412) await expect(head).toHaveAttribute('data-peek', 'off'); // 내릴 때 숨고
    await page.evaluate(() => window.scrollTo(0, 3900));
    if (width === 412) await expect(head).toHaveAttribute('data-peek', 'on'); // 올릴 때 나온다
    const at = await y(page), long = await page.evaluate(() => document.documentElement.scrollHeight);
    await icon(page).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('[data-cm-text]')).toBeFocused();
    // scrollHeight는 소수점을 올림·내림한 값이라 1px은 같은 길이로 본다(메모 칸이 빠졌다면 100px 넘게 줄어든다).
    expect(Math.abs(await page.evaluate(() => document.documentElement.scrollHeight) - long), '옮긴 자리는 비워 둔다').toBeLessThanOrEqual(1);
    await page.keyboard.type('위에서 남긴 메모');
    await sheet(page).getByRole('button', { name: '메모 남기기', exact: true }).click();
    await expect(sheet(page).locator('[data-cm-count]')).toHaveText('메모 1');
    await expect(sheet(page).locator('[data-cm-text]')).toHaveValue('');
    expect(server.posts).toEqual([{ workspace_id: 'w', target_type: 'note', target_id: LONG, target_title: '긴 가상 노트', body: '위에서 남긴 메모' }]);
    // 쓰다 만 글은 닫아도 남는다. 뒤로가기는 칸만 닫는다.
    await sheet(page).locator('[data-cm-text]').fill('쓰다 만 글');
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('[data-note-detail]')).toBeVisible();
    expect(await y(page)).toBe(at);
    await expect(icon(page)).toHaveAttribute('aria-label', '메모 1');
    await expect(icon(page).locator('.note-memo-n')).toHaveText('1');
    await expect(foot(page).locator('.memo-th-row')).toHaveText([/위에서 남긴 메모/]);
    await expect(foot(page).locator('[data-cm-text]')).toHaveValue('쓰다 만 글');
    // 맨 아래 칸에서 남겨도 아이콘 개수가 함께 바뀐다.
    await foot(page).locator('[data-cm-text]').fill('아래에서 남긴 메모');
    await foot(page).getByRole('button', { name: '메모 남기기', exact: true }).click();
    await expect(page.locator('[data-note-head-main] .note-memo-n')).toHaveText('2');
    await page.evaluate(() => window.scrollTo(0, 0));
    // Esc·바깥 누름으로도 닫힌다(노트는 그대로).
    for (const how of ['esc', 'outside']) {
      await icon(page).click();
      await expect(sheet(page).locator('.memo-th-row')).toHaveCount(2);
      if (how === 'esc') await page.keyboard.press('Escape'); else await page.mouse.click(20, 300);
      await expect(sheet(page)).toHaveCount(0);
      await expect(page.locator('[data-note-detail]')).toBeVisible();
    }
    await expect(foot(page)).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test(`NMR1 수정 중에도 같은 아이콘으로 메모, 쓰던 본문은 그대로 (${width})`, async ({ page }) => {
    const { errors, server } = await fixture(page, width, { memos: [memoRow(1, OTHER)] });
    await openNote(page, OTHER);
    await page.locator('[data-note-more]').click();
    await page.locator('#noteDocMenu').getByRole('button', { name: '수정', exact: true }).click();
    const ed = page.locator('[data-note-body-field] [contenteditable="true"]').first();
    await expect(ed).toBeVisible(); await expect(page.locator('[data-note-edit-actions]')).toBeVisible();
    await ed.click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' 쓰는 중인 글');
    await expect(icon(page)).toHaveCount(1);
    await expect(icon(page)).toHaveAttribute('aria-label', '메모 1');
    await icon(page).click();
    await expect(sheet(page).locator('[data-cm-text]')).toBeFocused();
    await page.keyboard.type('수정 중 메모');
    await sheet(page).getByRole('button', { name: '메모 남기기', exact: true }).click();
    await expect(sheet(page).locator('.memo-th-row')).toHaveCount(2);
    expect(server.posts.map(p => p.body)).toEqual(['수정 중 메모']);
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(ed).toContainText('쓰는 중인 글');
    await expect(page.locator('[data-note-editor]')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test(`NMR1 메모 30개: 쓰기 칸이 판 안에 보이고, 줄 메뉴·되돌리기가 판 안에서 된다, 빈 노트·목록 갔다 오기 (${width})`, async ({ page }) => {
    const { errors, server } = await fixture(page, width, { memos: Array.from({ length: 30 }, (_, i) => memoRow(i + 1)), dark: width === 720 });
    await openNote(page, LONG);
    await expect(icon(page).locator('.note-memo-n')).toHaveText('30');
    await icon(page).click();
    const write = sheet(page).locator('[data-cm-text]');
    await expect(write).toBeFocused(); await expect(write).toBeInViewport({ ratio: 1 });
    const box = await sheet(page).boundingBox(); expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
    await sheet(page).evaluate(p => { p.scrollTop = 0; });
    await expect(write).toBeInViewport({ ratio: 1 }); // 목록을 올려 봐도 쓰기 칸은 아래에
    // 줄 메뉴와 [되돌리기] 알림은 판 위에서 눌린다.
    const first = sheet(page).locator('.memo-th-row').first();
    if (width < 761) await first.locator('[data-cm-more]').click(); else await first.click({ button: 'right', position: { x: 20, y: 8 } });
    await page.locator('#rowMenu').getByRole('button', { name: '메모 삭제', exact: true }).click();
    await expect(sheet(page).locator('[data-cm-count]')).toHaveText('메모 29');
    await page.locator('#kptuNotice').getByRole('button', { name: '되돌리기' }).click();
    await expect(sheet(page).locator('[data-cm-count]')).toHaveText('메모 30');
    expect(server.deletes.length).toBe(1);
    await page.keyboard.press('Escape'); await expect(sheet(page)).toHaveCount(0);
    // 목록(다른 노트)으로 갔다 와도 개수·칸이 그 노트 것이다.
    if (width < 761) await page.locator('[data-note-back]').click(); else await page.goBack();
    await expect(page.locator('[data-note-detail]')).toBeHidden();
    await openNote(page, EMPTY);
    await expect(icon(page)).toHaveAttribute('aria-label', '메모');
    await icon(page).click();
    await expect(sheet(page).locator('[data-cm-count]')).toHaveText('메모 0'); await expect(write).toBeFocused();
    await page.keyboard.press('Escape'); await expect(sheet(page)).toHaveCount(0);
    await expect(foot(page).locator('[data-cm-count]')).toHaveText('메모 0');
    expect(errors).toEqual([]);
  });
}

test('NMR1 폰 자판이 올라오면 판이 자판 위에서 끝나고 쓰기 칸이 보인다 (412)', async ({ page }) => {
  await fixture(page, 412, { memos: Array.from({ length: 30 }, (_, i) => memoRow(i + 1)) });
  await openNote(page, LONG); await icon(page).click();
  // 앱 공용 자판 감지가 다는 표시를 그대로 흉내 낸다(화면 위만 덮는 자판 360px).
  await page.evaluate(() => { document.body.classList.add('kptu-mobile-keyboard'); document.documentElement.classList.add('kptu-mobile-keyboard'); document.documentElement.style.setProperty('--kptu-keyboard-inset', '360px'); });
  await expect.poll(async () => { const b = await sheet(page).locator('[data-cm-text]').boundingBox(); return b.y + b.height; }).toBeLessThanOrEqual(900 - 360);
  expect((await sheet(page).boundingBox()).y).toBeGreaterThanOrEqual(0);
});

// 글 일부에 다는 메모는 저장한 글과 같은 길(고른 글 막대 [메모])로 노트에서도 된다: 형광펜 자리 + 문단 아래 줄 + 메모 칸 줄(고른 글 인용) + 모아 보기에서 그 자리로.
for (const width of [412, 1280]) test(`NMR1 노트 글 일부를 골라 [메모] → 그 문장에 달리고 모아 보기에서 그 자리로 (${width})`, async ({ page }) => {
  const { errors, server, marks } = await fixture(page, width);
  await openNote(page, LONG);
  const para = page.locator('[data-basket-read-text]').getByText(SENT);
  await para.scrollIntoViewIfNeeded();
  if (width === 412) await para.tap({ position: { x: 12, y: 8 } });
  await para.evaluate((el, t) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n = w.nextNode(); while (n && !n.data.includes(t)) n = w.nextNode();
    const at = n.data.indexOf(t), r = document.createRange(); r.setStart(n, at); r.setEnd(n, at + t.length);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event('selectionchange'));
  }, SENT);
  if (width > 900) await para.dispatchEvent('mouseup', { bubbles: true });
  const bar = page.locator('div[data-hl-bar]');
  await bar.getByRole('button', { name: '메모', exact: true }).click();
  await page.locator('#kptuAskField').fill('이 문장 메모');
  await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).click();
  await expect.poll(() => server.posts).toMatchObject([{ target_type: 'note', target_id: LONG, quote: SENT, body: '이 문장 메모' }]);
  await expect.poll(() => marks.length).toBe(1); expect(marks[0]).toMatchObject({ source_type: 'note', source_id: LONG, quote: SENT });
  await expect(page.locator('[data-basket-read-text] mark.hl-mark')).toHaveText(SENT);
  await expect(page.locator('[data-basket-read-text] .hl-memo-line')).toHaveAttribute('data-memo', '이 문장 메모');
  await expect(page.locator('[data-note-head-main] .note-memo-n')).toHaveText('1');
  await expect(foot(page).locator('.memo-th-quote')).toHaveText(SENT);
  // 목록으로 갔다가 [밑줄·메모] › [메모] 줄을 누르면 본문 속 그 자리가 보인다.
  await page.goBack(); await expect(page.locator('[data-note-detail]')).toBeHidden();
  await noteViewOpen(page, 'comment');
  await page.locator('#noteRows [data-memo-line]').filter({ hasText: '이 문장 메모' }).locator('[data-memo-open]').click();
  await expect(page.locator('[data-basket-read-text] mark.hl-mark')).toBeInViewport();
  expect(errors).toEqual([]);
});
