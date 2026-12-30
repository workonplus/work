// SAVE1 노트 [큰 창에서 수정]: 저장해도 창이 남으므로 [저장] 단추만 보고 저장됐는지 안다(12/28 표의 '뒤에').
// 할 일 PC 오른쪽 붙은 칸은 [저장]이 없고(바꾸면 바로 저장, S51-13) 상태 글이 알린다 — enter-save.spec.mjs가 본다.
// 공용 한 곳: app/save-guard.mjs + ui-standard.css 'SAVE1'. 가짜 서버·가짜 글만.
import { test, expect } from '@playwright/test';
import { openBig, hold } from './helpers/note-big-window.mjs';

const state = (save, want) => expect(save).toHaveAttribute('data-save-state', want);
const tick = save => save.evaluate(el => { const s = getComputedStyle(el, '::before'); return s.content.includes('✓') && s.display !== 'none'; });
// 폭은 커서가 있는 곳에 따라 단축키 글자(Ctrl+↵)만큼 다르므로(UI-엔터저장) 같은 칸에 커서를 둔 때끼리 견준다.
const box = async save => { const r = await save.boundingBox(); return [r.width, r.height].map(v => Math.round(v * 10) / 10); };

const bg = save => save.evaluate(el => getComputedStyle(el).backgroundColor);

for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`SAVE1 노트 큰 창 ${width}: 열면 꺼짐(✓), 글·제목을 고치면 켜짐, 되돌리면 꺼짐, 저장 중 → 꺼짐, 실패하면 켜짐`, async ({ page }) => {
    const f = await openBig(page, width, height);
    await state(f.save, 'saved'); expect(await tick(f.save)).toBe(true);
    await f.save.click({ force: true }); // 꺼진 단추: 아무것도 보내지 않는다(아래에서 보낸 것 셋)
    await f.field.focus(); const at = await box(f.save), off = await bg(f.save); await f.field.press('End'); await page.keyboard.type('!'); await state(f.save, 'on'); expect(await box(f.save)).toEqual(at); expect(await tick(f.save)).toBe(false); expect(await bg(f.save)).not.toBe(off);
    await page.keyboard.press('Backspace'); await state(f.save, 'saved'); expect(await box(f.save)).toEqual(at);
    await f.title.fill('고친 가상 제목'); await state(f.save, 'on'); await f.title.fill('가상 노트'); await state(f.save, 'saved');
    await f.title.fill('고친 가상 제목');
    const free = hold(f.gate); await f.save.click(); await state(f.save, 'busy');
    await f.field.press('End'); await page.keyboard.type('?'); await state(f.save, 'on'); // 저장 중에 또 고침
    free(); await expect(f.win.locator('.ed-window-status')).toHaveText('저장했어요'); await state(f.save, 'on');
    f.gate.fail = true; await f.save.click(); await expect(f.win.locator('.ed-window-status')).not.toHaveText(/저장했어요|저장 중|^$/); await state(f.save, 'on'); await expect(f.field).toContainText('가상 노트 글?');
    f.gate.fail = false; await f.save.click(); await state(f.save, 'saved');
    expect(f.gate.saves).toHaveLength(3); expect(f.note.title).toBe('고친 가상 제목'); expect(f.note.raw_text).toBe('가상 노트 글?'); await expect(f.win).toBeVisible(); expect(f.errors).toEqual([]);
  });

  test(`SAVE1 노트 큰 창 ${width}: 작은 칸에서 고치던 안 저장된 글을 들고 열리면 처음부터 켜져 있고, 그대로 눌러도 저장된다`, async ({ page }) => {
    const f = await openBig(page, width, height, { before: async small => { await small.press('End'); await page.keyboard.type(' 덧붙임'); } });
    await expect(f.field).toContainText('가상 노트 글 덧붙임'); await state(f.save, 'on'); expect(await tick(f.save)).toBe(false);
    for (let i = 0; i < 4; i++) { await f.field.press('End'); await page.keyboard.press('Backspace'); } // 서버에 있는 글과 같아짐
    await state(f.save, 'saved');
    await page.keyboard.type(' 덧붙임'); await state(f.save, 'on');
    await f.save.click(); await state(f.save, 'saved'); expect(f.gate.saves.map(s => s.raw_text)).toEqual(['가상 노트 글 덧붙임']);
    expect(f.errors).toEqual([]);
  });
}
