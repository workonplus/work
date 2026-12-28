import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { homeLineReady, openDayPanel } from './helpers/habit-panel.mjs';
import { repeatServer, repeatTrack as T, repeatEntry as E, REPEAT_TODAY as TODAY } from './helpers/repeat-server.mjs';
// SAVE1(2026-12-28 사용자 요청): 저장한 뒤에도 남아 있는 [저장]은 단추만 보고 저장됐는지 안다.
// 고친 것 없음 = 꺼짐(✓), 고치면 바로 켜짐, 되돌리면 꺼짐, 누르면 저장 중, 서버가 받으면 꺼짐, 실패하면 켜짐, 저장 중에 또 고치면 켜진 채. 폭은 안 바뀐다.
// 공용 한 곳: app/save-guard.mjs(saveLook·saveAttrs·paintSave) + ui-standard.css 'SAVE1'. 오늘 마음은 mind-tab.spec.mjs, AI 비용은 ai-usage-line.spec.mjs. 가짜 서버·가짜 이름만.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const TRACKS = [T('m', '식사', { shape: 'meal', cadence: 'log' }), T('w', '걷기', { shape: 'steps', sort: 1 }), T('b', '영어 공부', { fields: { minutes: true, memo: true }, sort: 2 }), T('n', '물 마시기', { fields: { number_unit: '잔' }, sort: 3 })];
const MEAL = E('meal1', 'm', TODAY, 'meal', { slot: 'breakfast', items: [{ name: '가상 국수', amount: '1인분', kcal: 480, carb_g: 88, protein_g: 16, fat_g: 4 }] });
const state = (save, want) => expect(save).toHaveAttribute('data-save-state', want);
const tick = save => save.evaluate(el => { const s = getComputedStyle(el, '::before'); return s.content.includes('✓') && s.display !== 'none'; });
const box = async save => { const r = await save.boundingBox(); return [r.x, r.width, r.height].map(v => Math.round(v * 10) / 10); };

async function boot(page, width, height, opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: TRACKS, entries: [MEAL], ...opts });
  // 기록 쓰기를 붙들거나(hold) 거절한다(fail).
  const gate = { hold: false, fail: false, sent: 0, free: () => {} };
  await openHome(page, { repeatLine: true, beforeLoad: async () => {
    await srv.install();
    await page.route(u => /\/rest\/v1\/app_repeat_(entries|checks)$/.test(u.pathname), async route => {
      if (route.request().method() === 'GET') return route.fallback();
      gate.sent++;
      if (gate.fail) return route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"fail"}' });
      if (gate.hold) await new Promise(r => { gate.free = r; });
      return route.fallback();
    });
  } });
  await homeLineReady(page, TRACKS);
  const open = async id => { await line(page).locator(`[data-repeat-chip="${id}"]`).click(); return line(page).locator(`[data-repeat-field="${id}"]`); };
  return { ...srv, errors, gate, open };
}

for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`SAVE1 ${width}: 식사 [저장] — 저장된 줄은 꺼짐(✓), 한 글자만 고쳐도 켜짐, 되돌리면 꺼짐, 누르면 저장 중 → 꺼짐`, async ({ page }) => {
    const f = await boot(page, width, height), field = await f.open('m');
    const save = field.locator('[data-meal-save]'), kcal = field.locator('[data-meal-k="kcal"]'), name = field.locator('[data-meal-k="name"]');
    await state(save, 'saved');
    await expect(save).toBeDisabled(); await expect(save).toHaveText('저장'); await expect(save).toHaveAttribute('title', '저장됨');
    expect(await tick(save)).toBe(true); expect(await save.evaluate(el => getComputedStyle(el).opacity)).toBe('1'); // 저장됨은 흐리지 않게 읽힌다
    const at = await box(save), color = await save.evaluate(el => getComputedStyle(el).color);
    await save.click({ force: true }); // 꺼진 단추는 눌러도 아무 일 없음(아래에서 보낸 것 0)
    await kcal.focus(); await kcal.press('End'); await kcal.pressSequentially('1');
    await state(save, 'on'); await expect(save).toBeEnabled(); expect(await tick(save)).toBe(false);
    expect(await save.evaluate(el => getComputedStyle(el).color)).not.toBe(color);
    expect(await box(save)).toEqual(at);
    await kcal.press('Backspace'); await state(save, 'saved');
    await name.fill('가상 국수 2인분'); await state(save, 'on');
    await name.fill(''); await state(save, 'off'); expect(await tick(save)).toBe(false); // 이름을 비운 것은 저장된 것으로 보이지 않는다
    await name.fill('가상 국수'); await state(save, 'saved');
    expect(f.gate.sent).toBe(0);
    f.gate.hold = true;
    await kcal.fill('500'); await save.click();
    await state(save, 'busy'); await expect(save).toHaveAttribute('aria-busy', 'true'); expect(await tick(save)).toBe(false); expect(await box(save)).toEqual(at);
    await save.click({ force: true }); // 겹쳐 눌러도 한 번만
    await expect.poll(() => f.gate.sent).toBe(1);
    f.gate.hold = false; f.gate.free();
    await state(save, 'saved'); expect(await box(save)).toEqual(at);
    await expect(page.locator('.kptu-notice').filter({ hasText: '저장했어요.' })).toBeVisible();
    expect(f.gate.sent).toBe(1); expect(f.state.entries.find(e => e.id === 'meal1').data.items[0].kcal).toBe(500);
    expect(f.errors).toEqual([]);
  });

  test(`SAVE1 ${width}: 식사 [저장] — 실패하면 다시 켜져 누를 수 있고, 저장 중에 또 고치면 켜진 채 남는다`, async ({ page }) => {
    const f = await boot(page, width, height), field = await f.open('m');
    const save = field.locator('[data-meal-save]'), kcal = field.locator('[data-meal-k="kcal"]');
    f.gate.fail = true;
    await kcal.fill('510'); await kcal.press('Enter');
    await expect(page.getByRole('button', { name: '다시 시도' }).first()).toBeVisible();
    await state(save, 'on'); await expect(kcal).toHaveValue('510');
    f.gate.fail = false;
    await save.click(); await state(save, 'saved');
    await expect.poll(() => f.state.entries.find(e => e.id === 'meal1').data.items[0].kcal).toBe(510);
    f.gate.hold = true;
    await kcal.fill('520'); await kcal.press('Enter'); await state(save, 'busy');
    await kcal.fill('530'); await state(save, 'on'); // 저장 중에 또 고침
    const got = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().includes('/app_repeat_entries'));
    f.gate.hold = false; f.gate.free(); await (await got).finished();
    await expect.poll(() => f.state.entries.find(e => e.id === 'meal1').data.items[0].kcal).toBe(520);
    await expect(save).not.toHaveAttribute('aria-busy', 'true'); await state(save, 'on'); await expect(kcal).toHaveValue('530');
    await save.click(); await state(save, 'saved');
    expect(f.state.entries.find(e => e.id === 'meal1').data.items[0].kcal).toBe(530);
    expect(f.errors).toEqual([]);
  });

  test(`SAVE1 ${width}: 식사 새 줄은 저장이 끝나야 꺼짐, [입력]은 넣을 글이 있을 때만 켜짐, 키보드로 눌러도 초점 그대로`, async ({ page }) => {
    const f = await boot(page, width, height, { entries: [] }), field = await f.open('m');
    const go = field.locator('[data-meal-go]'), q = field.locator('[data-meal-q]'), save = field.locator('[data-meal-save]');
    await state(go, 'off'); await expect(go).toBeDisabled();
    await q.fill('총 825 kcal, 탄 105 / 단 30 / 지 31'); await state(go, 'on');
    f.gate.hold = true;
    await go.click();
    await expect(field.locator('[data-meal-k="kcal"]')).toHaveValue('825');
    await state(go, 'off'); await state(save, 'busy');
    f.gate.hold = false; f.gate.free(); await state(save, 'saved');
    await field.locator('[data-meal-k="fat_g"]').fill('32'); await state(save, 'on');
    await save.focus(); await state(save, 'saved'); // 칸을 떠나면 저절로 저장된다(지금까지와 같음)
    await page.keyboard.press('Enter'); await expect(save).toBeFocused();
    f.gate.fail = true; await field.locator('[data-meal-k="fat_g"]').fill('33'); await save.focus(); await state(save, 'on');
    f.gate.fail = false; await page.keyboard.press('Enter'); await state(save, 'saved'); await expect(save).toBeFocused();
    expect(f.state.entries[0].data.items[0].fat_g).toBe(33);
    expect(f.errors).toEqual([]);
  });

  test(`SAVE1 ${width}: 습관 기록 칸·걸음 수 [저장]도 같은 규칙(실패하면 친 숫자가 남고 다시 눌러 저장)`, async ({ page }) => {
    const f = await boot(page, width, height, { checks: [{ track_id: 'b', day: TODAY, minutes: 20, memo: null }] });
    let field = await f.open('b'), save = field.locator('[data-repeat-save]');
    const min = field.locator('[data-repeat-input="minutes"]');
    await state(save, 'saved'); const at = await box(save);
    await min.fill('25'); await state(save, 'on'); await min.fill('20'); await state(save, 'saved');
    f.gate.hold = true; await min.fill('30'); await save.click(); await state(save, 'busy'); expect(await box(save)).toEqual(at);
    f.gate.hold = false; f.gate.free(); await state(save, 'saved'); expect(await box(save)).toEqual(at);
    f.gate.fail = true; await min.fill('40'); await save.click(); await state(save, 'on'); await expect(min).toHaveValue('40');
    f.gate.fail = false; await save.click(); await state(save, 'saved');
    expect(f.state.checks.find(c => c.track_id === 'b').minutes).toBe(40);

    field = await f.open('n'); save = field.locator('[data-repeat-save]'); // 숫자 칸: 넣은 것이 없으면 꺼짐(✓ 없음)
    await state(save, 'off'); expect(await tick(save)).toBe(false);
    await field.locator('[data-repeat-input="num"]').fill('3'); await state(save, 'on'); await save.click(); await state(save, 'saved');

    field = (await openDayPanel(page, 'w')).locator('[data-repeat-field="w"]'); save = field.locator('[data-walk-save]');
    const steps = field.locator('[data-walk-in]');
    await state(save, 'off');
    await steps.fill('7000'); await state(save, 'on'); await save.click(); await state(save, 'saved');
    f.gate.fail = true; await steps.fill('7500'); await save.click();
    await state(save, 'on'); await expect(steps).toHaveValue('7500');
    f.gate.fail = false; await save.click(); await state(save, 'saved');
    expect(f.state.entries.find(e => e.track_id === 'w').data.steps).toBe(7500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    expect(f.errors).toEqual([]);
  });
}
