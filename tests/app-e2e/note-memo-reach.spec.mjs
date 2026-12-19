import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';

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

for (const width of [412, 720, 1280]) {
  test(`NMR1 긴 노트: 읽던 자리에서 [메모] 한 번 → 바로 쓰고 남기기, 닫으면 그 자리·맨 아래 칸도 같은 목록 (${width})`, async ({ page }) => {
    const { errors, server } = await fixture(page, width);
    await openNote(page, LONG);
    await expect(icon(page)).toBeInViewport(); // 열자마자 보인다
    await expect(icon(page)).toHaveAttribute('aria-label', '메모');
    await expect(icon(page).locator('.note-memo-n')).toHaveCount(0); // 0이면 아이콘만
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(8000);
    // 글 가운데까지 읽다가: 폰 머리 줄은 위로 조금 밀면 나온다(NOTE-머리줄잠깐). 넓은 화면은 맨 위에서 본다.
    if (width === 412) { await page.evaluate(() => window.scrollTo(0, 4000)); await page.evaluate(() => window.scrollTo(0, 3900)); }
    const at = await y(page), long = await page.evaluate(() => document.documentElement.scrollHeight);
    await icon(page).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('[data-cm-text]')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollHeight), '옮긴 자리는 비워 둔다').toBe(long);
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
  await page.evaluate(() => { document.body.classList.add('kptu-mobile-keyboard'); document.documentElement.style.setProperty('--kptu-keyboard-inset', '360px'); });
  await expect.poll(async () => { const b = await sheet(page).locator('[data-cm-text]').boundingBox(); return b.y + b.height; }).toBeLessThanOrEqual(900 - 360);
  expect((await sheet(page).boundingBox()).y).toBeGreaterThanOrEqual(0);
});
