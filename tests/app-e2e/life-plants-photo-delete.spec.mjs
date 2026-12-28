import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantsServer, garden, row, PL, HOME } from './helpers/plants-server.mjs';
import { note, U } from './helpers/wardrobe-server.mjs';

// 요청 #4942: 식물 기록에서 여러 장 중 한 장만 [삭제](app/life-plants-shot.js). 이 기록에서 빼기만 — 노트 첨부·원본 파일은 그대로. 가짜 서버·가짜 식물만.
const att = id => ({ drive_file_id: id, file_name: `${id}.png`, mime_type: 'image/png', size: 70 });
const plant = () => [note(U(201), '가상 몬스테라', U(1), { props: { [PL.no]: 'P-001', [PL.place]: HOME, [PL.start]: '2026-07-01' }, attachments: ['f1', 'f2', 'f3', 'f4'].map(att) })];
// f1 = 대표 사진이자 9/20 기록의 첫 장, f4 = 10/03 기록의 한 장뿐인 사진(표시 없음)
const rowsOf = () => [row(1, U(201), '2026-10-03', { marks: [], photo_files: ['f4'] }), row(2, U(201), '2026-09-20', { marks: [], memo: '새 잎', photo_files: ['f1', 'f2', 'f3'] })];
const detail = page => page.locator('#plantsView [data-lw-detail]');
const shots = (page, day = '2026-09-20') => detail(page).locator(`[data-lp-day="${day}"] [data-lp-photo]`).evaluateAll(l => l.map(b => b.dataset.lpPhoto));
const shot = (page, id) => detail(page).locator(`[data-lp-photo="${id}"]`);
// [삭제] 모양: 글자 경고색 + 위 구분선(어두운 크게 보기 창은 어두운 바탕용 경고색)
const dangerLook = (el, token = '--kptu-danger') => el.evaluate((b, token) => {
  const probe = document.createElement('span'); probe.style.color = `var(${token})`; document.body.append(probe); const red = getComputedStyle(probe).color; probe.remove();
  return { red: getComputedStyle(b).color === red, line: parseFloat(getComputedStyle(b, '::before').borderTopWidth) > 0 || parseFloat(getComputedStyle(b).borderTopWidth) > 0 };
}, token);
const undo = page => page.getByRole('button', { name: '되돌리기' }).click();

for (const [label, width, height, touch] of [['폰 412', 412, 860, true], ['PC 1280', 1280, 900, false]]) test.describe(label, () => {
  test.use({ hasTouch: touch });
  async function open(page, { rows = rowsOf() } = {}) {
    await page.setViewportSize({ width, height }); const errors = [], writes = []; page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (r.method() !== 'GET' && r.method() !== 'OPTIONS') writes.push({ m: r.method(), url: r.url(), body: r.postData() || '' }); });
    const srv = plantsServer(page, { folders: garden(), notes: plant(), rows });
    await openHome(page, { menuLayout: null, query: '?view=plants', beforeLoad: srv.install });
    await page.locator(`#plantsView [data-lw-open="${U(201)}"]`).click(); await expect(shot(page, 'f2')).toBeVisible();
    writes.length = 0;
    const at = id => srv.t.rows.find(r => r.id === id), names = () => srv.row(U(201)).attachments.map(a => a.drive_file_id);
    // 원본·첨부를 지우는 요청이 없었고 첨부 네 개가 그대로
    const keptFiles = () => { expect(writes.filter(w => w.m === 'DELETE' || /"action":"[^"]*(delete|trash|remove|purge)/i.test(w.body))).toEqual([]); expect([...names()].sort()).toEqual(['f1', 'f2', 'f3', 'f4']); };
    return { ...srv, errors, writes, at, names, keptFiles };
  }
  // 폰 = 꾹 누르기, PC = 우클릭
  async function menu(page, id) {
    const target = shot(page, id); await target.scrollIntoViewIfNeeded();
    if (!touch) await target.click({ button: 'right' });
    else {
      const b = await target.boundingBox(), c = await page.context().newCDPSession(page), p = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
      await expect(page.locator('#shareMenu')).toBeVisible();
      await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await expect(page.locator('#shareMenu [data-share-act]').last()).toHaveText('삭제'); // 사진 메뉴 하나(복사·다운로드·삭제), 맨 아래
    expect(await dangerLook(page.locator('#shareMenu [data-share-act="delete"]'))).toEqual({ red: true, line: true }); // RC1-06
    await expect(page.locator('#shareMenu [data-share-act="copy"]')).toHaveCount(1);
    await page.waitForTimeout(900); // 손가락을 뗄 때 따라오는 클릭을 삼키는 시간(0.8초)이 지난 뒤 누른다
    return page.locator('#shareMenu [data-share-act="delete"]');
  }

  test('사진 메뉴 [삭제]: 그 한 장만 빠지고 순서·글 유지, 원본 그대로, 되돌리기', async ({ page }) => {
    const { errors, at, keptFiles } = await open(page), rowId = U(902);
    const del = await menu(page, 'f2'); await expect(del).toHaveCount(1); await del.click();
    await expect.poll(() => shots(page)).toEqual(['f1', 'f3']);
    expect(at(rowId)).toMatchObject({ memo: '새 잎', photo_files: ['f1', 'f3'], deleted_at: null });
    await expect(page.locator('.basket-photo-view')).toHaveCount(0); // 꾹 누른 뒤 따라오는 누름이 크게 보기를 열지 않음
    keptFiles();
    await undo(page);
    await expect.poll(() => shots(page)).toEqual(['f1', 'f2', 'f3']);
    expect(at(rowId)).toMatchObject({ memo: '새 잎', photo_files: ['f1', 'f2', 'f3'] }); expect(errors).toEqual([]);
  });

  test('Delete 키: 설명 붙은 마지막 사진을 빼면 설명은 앞 사진이 잇고, 대표 사진을 빼면 남은 사진이 대표. 되돌리면 함께 돌아온다', async ({ page }) => {
    const { errors, at, names, keptFiles } = await open(page), rowId = U(902);
    await shot(page, 'f3').focus(); await page.keyboard.press('Delete');
    await expect.poll(() => shots(page)).toEqual(['f1', 'f2']);
    await expect(detail(page).locator('[data-lp-day="2026-09-20"] .lp-cap')).toHaveText('새 잎');
    await expect(shot(page, 'f2')).toBeFocused();
    await shot(page, 'f1').focus(); await page.keyboard.press('Delete');
    await expect.poll(() => shots(page)).toEqual(['f2']);
    await expect.poll(() => names()[0]).toBe('f4'); // 남은 기록 중 가장 최근 사진이 대표
    keptFiles();
    await undo(page);
    await expect.poll(() => shots(page)).toEqual(['f1', 'f2']);
    await expect.poll(() => names()[0]).toBe('f1');
    expect(at(rowId).photo_files).toEqual(['f1', 'f2']); expect(errors).toEqual([]);
  });

  test('한 장뿐이던 기록(글·표시 없음)은 줄이 사라지고(휴지통), 되돌리면 살아난다', async ({ page }) => {
    const { errors, at, keptFiles } = await open(page), rowId = U(901);
    await (await menu(page, 'f4')).click();
    await expect(detail(page).locator('[data-lp-day="2026-10-03"]')).toHaveCount(0);
    expect(at(rowId).deleted_at).toBeTruthy(); expect(at(rowId).photo_files).toEqual(['f4']); keptFiles();
    await undo(page);
    await expect.poll(() => shots(page, '2026-10-03')).toEqual(['f4']); expect(errors).toEqual([]);
  });

  test('크게 보기 ⋯ [삭제]·Delete 키도 같은 길', async ({ page }) => {
    const { errors, at, keptFiles } = await open(page), rowId = U(902), box = page.locator('.basket-photo-view');
    await shot(page, 'f2').click(); await box.locator('[aria-label="사진 메뉴"]').first().click(); expect(await dangerLook(box.getByText('삭제', { exact: true }), '--kptu-bar-danger')).toEqual({ red: true, line: true });
    await box.getByText('삭제', { exact: true }).click();
    await expect(box).toHaveCount(0); await expect.poll(() => shots(page)).toEqual(['f1', 'f3']);
    await shot(page, 'f3').click(); await expect(box).toBeVisible(); await page.keyboard.press('Delete');
    await expect(box).toHaveCount(0); await expect.poll(() => shots(page)).toEqual(['f1']);
    expect(at(rowId)).toMatchObject({ memo: '새 잎', photo_files: ['f1'] }); keptFiles(); expect(errors).toEqual([]);
  });

  test('남은 기록 사진이 없으면 대표 없음(상세·목록 빈 자리), 새로고침 뒤에도 그대로, 되돌리면 원래 대표', async ({ page }) => {
    const { errors, names, row: noteRow, keptFiles } = await open(page);
    const hero = detail(page).locator('[data-lw-hero] button'), card = page.locator(`#plantsView [data-lw-card="${U(201)}"] [data-lw-photo]`);
    await (await menu(page, 'f4')).click(); await expect(detail(page).locator('[data-lp-day="2026-10-03"]')).toHaveCount(0);
    for (const [n, id] of ['f3', 'f2'].entries()) { await shot(page, id).focus(); await page.keyboard.press('Delete'); await expect.poll(() => shots(page)).toEqual(['f1', 'f2', 'f3'].slice(0, 2 - n)); }
    await expect(hero).not.toHaveClass(/is-empty/);
    await shot(page, 'f1').focus(); await page.keyboard.press('Delete');
    await expect(hero).toHaveClass(/is-empty/); await expect(hero).toContainText('사진 넣기'); await expect(card).toHaveCount(0);
    expect([...noteRow(U(201)).metadata.plant_cover_off].sort()).toEqual(['f1', 'f2', 'f3', 'f4']); keptFiles();
    await page.reload(); await page.waitForFunction(() => document.querySelector('#appView')?.classList.contains('kptu-ui-ready')); await expect(detail(page).locator('[data-lw-title]')).toBeVisible(); // 새로고침해도 보던 식물 그대로(주소에 적힘) — 한 순간만 보고 목록 줄을 누르지 않는다
    await expect(page.locator(`#plantsView [data-lw-card="${U(201)}"]`)).toBeAttached(); await expect(card).toHaveCount(0);
    await expect(hero).toHaveClass(/is-empty/); expect(errors).toEqual([]); expect(names()).toHaveLength(4);
  });

  test('하나뿐인 대표 사진 삭제 → 빈 자리, [되돌리기] → 원래 대표', async ({ page }) => {
    const { errors, names } = await open(page, { rows: [row(2, U(201), '2026-09-20', { marks: [], photo_files: ['f1', 'f2'] })] });
    const hero = detail(page).locator('[data-lw-hero] button');
    await shot(page, 'f2').focus(); await page.keyboard.press('Delete'); await expect.poll(() => shots(page)).toEqual(['f1']);
    await shot(page, 'f1').focus(); await page.keyboard.press('Delete'); await expect(hero).toHaveClass(/is-empty/);
    await undo(page);
    await expect.poll(() => shots(page)).toEqual(['f1']); await expect(hero).not.toHaveClass(/is-empty/); expect(names()[0]).toBe('f1'); expect(errors).toEqual([]);
  });
});
