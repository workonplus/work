// SAVE2(2026-12-30 사용자 요청): 저장해도 창이 남는 노트 큰 창의 [저장 후 닫기]. [저장]은 전처럼 창을 남긴다(SAVE1, note-big-save-state.spec.mjs).
// 업무 자료에서 연 같은 창은 library-note-pane.spec.mjs 'SAVE2 …'. 가짜 서버·가짜 글만.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { openBig, hold, place } from './helpers/note-big-window.mjs';

const READ = '[data-basket-read-text]';
const status = f => f.win.locator('.ed-window-status');
async function backAtRead(page, f, text) {
  await expect(f.win).toHaveCount(0);
  await expect(page.locator('[data-note-edit-actions]')).toBeHidden();
  await expect(page.locator(READ)).toHaveText(text);
  await expect.poll(() => place(page), { message: '읽던 그 자리(주소·겹·기록 칸)' }).toEqual(f.read);
}
async function backToList(page) {
  await page.goBack();
  await expect(page.locator('[data-note-detail]')).toBeHidden(); await expect(page.locator('[data-note-list]')).toBeVisible();
}

for (const [width, height] of [[412, 915], [344, 882], [690, 829], [1280, 900]]) {
  test(`SAVE2 노트 큰 창 ${width}: 단추 셋이 한 줄에 온전히, 고친 뒤 누르면 저장하고 닫혀 읽기가 새 글이고 뒤로 한 번이 목록`, async ({ page }) => {
    const f = await openBig(page, width, height);
    const row = f.win.locator('.ed-window-actions button');
    await expect(row).toHaveText(['취소', '저장', '저장 후 닫기']);
    await expect(f.saveClose).toHaveAccessibleName('노트 저장 후 닫기');
    const boxes = await row.evaluateAll(bs => bs.map(b => { const r = b.getBoundingClientRect(), t = document.createRange(); t.selectNodeContents(b); const w = t.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, lines: t.getClientRects().length, inside: w.left >= r.left && w.right <= r.right, look: ['backgroundColor', 'borderTopWidth', 'color', 'fontSize', 'height'].map(k => getComputedStyle(b)[k]) }; }));
    for (const b of boxes) { expect(b.lines).toBe(1); expect(b.inside).toBe(true); expect(Math.abs(b.top - boxes[0].top)).toBeLessThan(1); expect(b.bottom).toBeLessThanOrEqual(height); expect(b.left).toBeGreaterThanOrEqual(0); expect(b.right).toBeLessThanOrEqual(width); }
    expect(boxes[0].right).toBeLessThanOrEqual(boxes[1].left); expect(boxes[1].right).toBeLessThanOrEqual(boxes[2].left);
    expect(boxes[2].look, '새 단추는 [취소]와 같은 보조 단추(채우지 않음)').toEqual(boxes[0].look); expect(boxes[2].look[0]).toBe('rgba(0, 0, 0, 0)');
    await f.field.press('End'); await page.keyboard.type('!');
    await f.saveClose.click();
    await backAtRead(page, f, '가상 노트 글!');
    expect(f.gate.saves).toHaveLength(1); expect(f.note.raw_text).toBe('가상 노트 글!');
    await backToList(page); expect(f.errors).toEqual([]);
  });

  test(`SAVE2 노트 큰 창 ${width}: 고친 것이 없으면 묻지도 보내지도 않고 닫힌다([저장]이 ✓일 때, [저장]한 뒤에도)`, async ({ page }) => {
    const f = await openBig(page, width, height);
    await expect(f.save).toHaveAttribute('data-save-state', 'saved'); await expect(f.saveClose).not.toHaveAttribute('aria-disabled');
    await f.saveClose.click(); await backAtRead(page, f, '가상 노트 글'); expect(f.gate.saves).toHaveLength(0);
    await page.locator('[data-note-detail] [data-note-more]').dispatchEvent('click'); await page.locator('#noteDocMenu').getByRole('button', { name: '수정', exact: true }).click();
    await page.locator('[data-note-big-write]').click(); await expect(f.field).toBeVisible();
    await f.title.fill('고친 가상 제목'); await f.save.click(); await expect(status(f)).toHaveText('저장했어요'); await expect(f.win).toBeVisible(); // [저장]은 창을 남긴다
    await f.saveClose.click(); await backAtRead(page, f, '가상 노트 글');
    expect(f.gate.saves).toHaveLength(1); expect(f.note.title).toBe('고친 가상 제목'); await expect(page.locator('#edwCloseSheet')).toHaveCount(0);
    await backToList(page); expect(f.errors).toEqual([]);
  });

  test(`SAVE2 노트 큰 창 ${width}: 실패하면 창·글·까닭이 남고, 저장 중에는 두 번 보내지 않으며, 저장 중에 더 쓴 글까지 저장하고 닫힌다`, async ({ page }) => {
    const f = await openBig(page, width, height);
    await f.field.press('End'); await page.keyboard.type('!');
    f.gate.fail = true; await f.saveClose.click();
    await expect(status(f)).toHaveText(/저장하지 못했어요/); await expect(f.field).toHaveText('가상 노트 글!'); await expect(f.save).toHaveAttribute('data-save-state', 'on'); await expect(f.saveClose).not.toHaveAttribute('aria-disabled');
    f.gate.fail = false; const free = hold(f.gate);
    await f.saveClose.click(); await expect(f.saveClose).toHaveAttribute('aria-disabled', 'true');
    await f.saveClose.click({ force: true }); await f.save.click({ force: true });
    await expect(status(f)).toHaveText('저장 중…');
    await f.field.press('End'); await page.keyboard.type('?'); await expect(f.field).toHaveText('가상 노트 글!?');
    free();
    await backAtRead(page, f, '가상 노트 글!?');
    expect(f.gate.saves.map(s => s.raw_text)).toEqual(['가상 노트 글!', '가상 노트 글!', '가상 노트 글!?']);
    await backToList(page); expect(f.errors).toEqual([]);
  });
}

test('SAVE2 노트 큰 창 1280: 작은 칸에서 고치던 안 저장된 글을 들고 열려도 저장하고 닫힌다 · Ctrl+Enter는 저장만 · Tab은 [저장] 다음', async ({ page }) => {
  const f = await openBig(page, 1280, 900, { before: async small => { await small.press('End'); await page.keyboard.type(' 덧붙임'); } });
  await expect(f.save).toHaveAttribute('data-save-state', 'on');
  await f.save.focus(); await page.keyboard.press('Tab'); await expect(f.saveClose).toBeFocused();
  await page.keyboard.press('Enter'); await backAtRead(page, f, '가상 노트 글 덧붙임'); expect(f.gate.saves).toHaveLength(1);
  await page.locator('[data-note-detail] [data-note-more]').dispatchEvent('click'); await page.locator('#noteDocMenu').getByRole('button', { name: '수정', exact: true }).click();
  await page.locator('[data-note-big-write]').click(); await expect(f.field).toBeVisible();
  await f.field.press('End'); await page.keyboard.type('!'); await page.keyboard.press('Control+Enter');
  await expect(status(f)).toHaveText('저장했어요'); await expect(f.win).toBeVisible(); expect(f.errors).toEqual([]);
});

// 창만 따로 띄워 본다: 사진이 올라가는 중·실패, 글자 수, 다른 종류의 창.
async function openAlone(page, opts) {
  await page.setViewportSize({ width: 412, height: 915 }); await openHome(page);
  await page.evaluate(async o => {
    const m = await import('/app/ed-window.js'), t = window.__t = { saves: [], closed: [], adds: 0 };
    t.win = m.openEdWindow({ text: '가상 글', limit: o.limit || 0, keepOpen: o.keepOpen !== false, auto: !!o.auto,
      photos: { instant: true, add: () => new Promise((ok, no) => { t.adds++; t.ok = () => ok({ src: 'drive:photo_1' }); t.no = () => no(new Error('실패')); }), src: () => '', load: async () => '' },
      save: { run: async r => { t.saves.push(JSON.stringify(r.value)); return { ok: true }; } }, onClose: r => t.closed.push(r.saved) });
    await t.win.ready;
  }, opts);
  return { win: page.locator('.ed-window'), saveClose: page.locator('[data-edw-save-close]'), t: fn => page.evaluate(fn) };
}
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
async function paste(page) {
  await page.locator('.ed-window .ProseMirror').evaluate((el, b64) => {
    const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), data = new DataTransfer(); data.items.add(new File([bytes], 'a.png', { type: 'image/png' }));
    el.focus(); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  }, PNG.toString('base64'));
  await expect.poll(() => page.evaluate(() => window.__t.adds)).toBeGreaterThan(0);
}
test('SAVE2 올라가는 사진: 다 올라간 뒤 그 사진까지 저장하고 닫는다(기다리는 동안 ✕로 묻고 계속 쓰면 저절로 닫히지 않는다)', async ({ page }) => {
  const f = await openAlone(page, {}); await f.win.locator('.ProseMirror').press('End'); await page.keyboard.type(' 더 씀'); await paste(page);
  await f.saveClose.click();
  await expect(f.win.locator('.ed-window-status')).toHaveText(/사진이 다 올라가면/); await expect(f.saveClose).toHaveAttribute('aria-disabled', 'true');
  await f.win.locator('.ed-window-close').click(); await expect(page.locator('#edwCloseSheet')).toBeVisible();
  await page.locator('#edwCloseSheet').getByRole('button', { name: '계속 쓰기' }).click(); await expect(f.saveClose).not.toHaveAttribute('aria-disabled');
  await f.saveClose.click(); expect(await f.t(() => window.__t.saves.length)).toBe(0);
  await f.t(() => window.__t.ok()); await expect(f.win).toHaveCount(0);
  const saves = await f.t(() => window.__t.saves); expect(saves).toHaveLength(1); expect(saves[0]).toContain('drive:photo_1'); expect(saves[0]).toContain('더 씀');
  expect(await f.t(() => window.__t.closed)).toEqual([true]);
});
test('SAVE2 못 올린 사진이 있으면 글은 저장하되 닫지 않고 까닭을 말한다', async ({ page }) => {
  const f = await openAlone(page, {}); await f.win.locator('.ProseMirror').press('End'); await page.keyboard.type(' 더 씀'); await paste(page);
  await f.t(() => window.__t.no()); await f.saveClose.click();
  await expect(f.win.locator('.ed-window-status')).toHaveText(/올리지 못한 사진이 있어/); await expect(f.win).toBeVisible(); expect(await f.t(() => window.__t.saves.length)).toBe(1);
});
test('SAVE2 글자 수를 넘으면 보내지 않고 창·글·까닭이 남는다', async ({ page }) => {
  const f = await openAlone(page, { limit: 5 }); await f.win.locator('.ProseMirror').press('End'); await page.keyboard.type(' 아주 길게 더 씀');
  await f.saveClose.click(); await expect(f.win.locator('.ed-window-status')).not.toHaveText(''); await expect(f.win.locator('.ProseMirror')).toContainText('아주 길게 더 씀');
  expect(await f.t(() => window.__t.saves.length)).toBe(0);
});
for (const [name, opts] of [['저장하면 닫히는 창', { keepOpen: false }], ['쓰는 대로 저장되는 창', { keepOpen: true, auto: true }]]) test(`SAVE2 ${name}에는 [저장 후 닫기]가 없다`, async ({ page }) => {
  const f = await openAlone(page, opts); await expect(f.win.locator('[data-edw-save]')).toBeVisible(); await expect(f.saveClose).toHaveCount(0);
});
