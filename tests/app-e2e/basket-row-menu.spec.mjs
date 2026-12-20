import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu, openForget } from './helpers/basket-kind.mjs';
import { expectNoteTitle } from './helpers/note-title.mjs';
import { noteTrash } from './helpers/note-trash.mjs';
import { closeNote } from './helpers/note-close.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { expectChoiceAtButton } from './helpers/choice-anchor.mjs';

// UI-업데이트목록메뉴: every update row has [복사] and [⋯] at its top right (same look and behavior as the note rows, UI-노트메뉴정리).
// The ⋯ holds 수정 · 연결하기 · 할 일로 · 노트로 · 삭제 (삭제 last, danger color) and opens right under the pressed ⋯.
// Esc (focus back to the ⋯), an outside press or choosing an item closes it; only one is open at a time. Each item reuses the
// update detail's own path: 수정 opens the detail in edit mode, 연결하기·할 일 만들기 open the detail with that panel open,
// 노트로 옮기기 asks once then moves like the detail's button, 삭제 is the detail's delete (same confirmation, server note-delete).
// Pressing the row itself still opens the detail; pressing ⋯ or [복사] does not. Phone 390 and PC 1280. Synthetic data only.
// UI-모바일노트복사메뉴: on a phone (390) the row has no [복사] button; [복사] is the first item of the ⋯ menu (same copy, same notice) and the
// title, preview, date and state run right up to the ⋯. PC (1280) is unchanged.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', stamp = '2026-10-06T01:00:00Z';
const A = '10000000-0000-4000-8000-0000000000a1', B = '10000000-0000-4000-8000-0000000000b2', C = '10000000-0000-4000-8000-0000000000c3';
async function fixture(page, width, {archived = null} = {}) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], writes = [], posts = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await openHome(page);
  const trash = await noteTrash(page, SB);
  const base = { workspace_id: 'w', kind: 'basket', title: null, created_at: stamp, updated_at: stamp, archived_at: null, ai_export_allowed: true, metadata: {} };
  const rows = [
    { ...base, id: A, raw_text: '합성 교섭 결과 공유\n다음 회의 10/27', occurred_at: '2026-10-06T03:00:00Z', attachments: [{ drive_file_id: 'f1', file_name: '합성.txt', mime_type: 'text/plain', size_bytes: 10 }] },
    { ...base, id: B, raw_text: '합성 둘째 업데이트', occurred_at: '2026-10-06T02:00:00Z', attachments: [], archived_at: archived },
    { ...base, id: C, raw_text: '', occurred_at: '2026-10-06T01:00:00Z', attachments: [{ drive_file_id: 'f2', file_name: '첨부만.pdf', mime_type: 'application/pdf', size_bytes: 10 }] },
  ];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const pick = row => (!q.get('kind') || 'eq.' + row.kind === q.get('kind')) && (!q.get('id') || 'eq.' + row.id === q.get('id'));
    if (req.method() === 'GET') { if (q.get('metadata')) return r.fulfill({ json: [] }); return r.fulfill({ json: rows.filter(pick).slice(Number(q.get('offset') || 0)) }); }
    if (req.method() === 'PATCH') { const body = req.postDataJSON(); writes.push({ query: Object.fromEntries(q), body }); const hit = rows.filter(pick); hit.forEach(row => Object.assign(row, body)); return r.fulfill({ json: hit }); }
    // 삭제 가로채기 흉내(TRASH-다른삭제 5단계): 행은 휴지통으로 가고 응답에는 지운 행이 없다.
    if (req.method() === 'DELETE') { writes.push({ method: 'DELETE', query: Object.fromEntries(q) }); const hit = rows.filter(pick); hit.forEach(row => { rows.splice(rows.indexOf(row), 1); trash.take(row, 0); }); return r.fulfill({ json: [] }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') || q.has('google_task_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  for (const t of ['app_documents', 'app_suborganizations', 'app_suborganization_assignees', 'app_spaces']) await page.route(SB + '/rest/v1/' + t + '?**', r => r.fulfill({ json: [] }));
  // 예전 서버 note-delete 경로는 더 쓰지 않는다: 불리면 posts에 남아 시험이 실패한다.
  await page.route(u => u.href === SB + '/functions/v1/basket-files?action=note-delete', r => { posts.push(JSON.parse(r.request().postData())); return r.fulfill({ status: 500, json: {} }); });
  await page.evaluate(() => { window.__copied = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => window.__copied.push(t), write: async () => {} } }); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await expect(page.locator(`[data-basket-row="${A}"]`)).toBeVisible();
  return { rows, writes, posts, errors, trash };
}
const press = async (page, l, width) => { await expect(l).toBeVisible(); if (width < 761) await l.tap(); else await l.click(); };
const menu = page => page.locator('#basketRowMenu');
const rowMore = (page, id) => page.locator(`[data-basket-row-more="${id}"]`);
const detail = page => page.locator('[data-basket-detail]');
// MU2-2 FORGET-보낼곳: 보낼 곳 갈래(노트 갈래·일정으로·노트로·하루 기록으로·사업 보고로 옮기기)는 ⋯ [보낼 곳…] 하위 창(공용 고르기 창) 안.
const SEND = new Set(['업무 노트에', '가족 노트에', '일정으로', '할 일로', '노트로', '하루 기록으로', '사업 보고로 옮기기']);
const sendSheet = page => page.locator('#forgetSendSheet');
async function choose(page, id, label, width) {
  await press(page, rowMore(page, id), width);
  await expect(menu(page)).toBeVisible();
  if (!SEND.has(label)) { await press(page, menu(page).getByRole('button', { name: label, exact: true }), width); return; }
  await press(page, menu(page).getByRole('button', { name: '보낼 곳…', exact: true }), width);
  await expect(sendSheet(page)).toBeVisible();
  await press(page, sendSheet(page).getByRole('button', { name: label, exact: true }), width);
}

for (const width of [390, 1280]) {
  test(`update row ⋯: one ⋯ ([복사] inside), items and order, opens under the ⋯, Esc·outside press close, one at a time ${width}`, async ({ page }, info) => {
    const f = await fixture(page, width);
    const more = rowMore(page, A), copy = page.locator(`[data-basket-row-copy="${A}"]`), row = page.locator(`[data-basket-row="${A}"]`);
    await expect(more).toHaveAccessibleName('합성 교섭 결과 공유 메뉴');
    // S52-20 한 목록: ⋯는 줄 아래 작은 줄 맨 끝 ⑥ 아이콘(누르는 범위 44px은 ::after). 줄에 [복사] 버튼은 없다([복사]는 ⋯ 메뉴 맨 위).
    const item = page.locator(`[data-basket-row-item="${A}"]`);
    const mb = await more.boundingBox(), ib = await item.boundingBox();
    expect(mb.x + mb.width).toBeGreaterThan(ib.x + ib.width - 24);
    // FORGET-줄단추정리: 줄에 × 아이콘은 없다([무시] 글자 단추). ⋯는 그 오른쪽.
    await expect(item.locator('.nbx-x')).toHaveCount(0);
    const db = await item.locator('[data-nbx-act="dismissed"]').boundingBox(); expect(db.x + db.width).toBeLessThanOrEqual(mb.x + 1);
    await expect(copy).toHaveCount(0); await expect(page.locator('[data-basket-row-copy]')).toHaveCount(0);
    await expect(row).toBeVisible();
    // A row with nothing to copy keeps only the ⋯, in the same place.
    const mc = await rowMore(page, C).boundingBox(); expect(Math.round(mc.x)).toBe(Math.round(mb.x));
    { await press(page, rowMore(page, C), width); await expect(menu(page).getByRole('button', { name: '복사', exact: true })).toHaveCount(0); await expect(menu(page).locator('button').nth(1)).toHaveText('수정'); await page.keyboard.press('Escape'); await expect(menu(page)).toBeHidden(); }
    await press(page, more, width);
    await expect(menu(page)).toBeVisible(); await expect(more).toHaveAttribute('aria-expanded', 'true');
    // MU2-2 FORGET-보낼곳: 잊지 말기 줄 ⋯ = [보낼 곳…] · 가는 줄 · 나머지(13 → 7), [참고함]·[보류로]는 줄 단추([참고함][무시])라 없음.
    await expect(menu(page).locator('button')).toHaveText(['보낼 곳…', '복사', '수정', '연결하기', '업무일지에 남기기', '삭제']);
    await expect(menu(page).getByRole('button', { name: '보낼 곳…', exact: true })).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(menu(page).locator('hr.nbx-menu-sep')).toHaveCount(1);
    await expect(menu(page).locator('button').last()).toHaveClass(/basket-menu-danger/);
    for (const b of await menu(page).locator('button').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44);
    const m = await menu(page).boundingBox();
    expect(m.y).toBeGreaterThanOrEqual(mb.y + mb.height - 1); expect(m.y - (mb.y + mb.height)).toBeLessThanOrEqual(12);
    expect(m.x).toBeGreaterThanOrEqual(0); expect(m.x + m.width).toBeLessThanOrEqual(width);
    await expect(menu(page).locator('button').first()).toBeFocused();
    await expect(detail(page)).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath(`update-row-menu-${width}.png`) });
    // Keyboard: Tab walks the items in order; Esc closes and returns focus to the ⋯.
    const items = menu(page).locator('button');
    for (let i = 1; i < 5; i++) { await page.keyboard.press('Tab'); await expect(items.nth(i)).toBeFocused(); }
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden(); await expect(more).toBeFocused(); await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(detail(page)).toBeHidden();
    // Enter on the focused ⋯ opens it again (keyboard).
    await page.keyboard.press('Enter'); await expect(menu(page)).toBeVisible(); await expect(items.first()).toBeFocused();
    // Pressing the ⋯ again closes it.
    await press(page, more, width); await expect(menu(page)).toBeHidden();
    // Only one at a time: another row's ⋯ (above the open menu, so it is not covered) moves the menu there.
    await press(page, rowMore(page, B), width); await expect(rowMore(page, B)).toHaveAttribute('aria-expanded', 'true');
    await press(page, more, width);
    await expect(menu(page)).toBeVisible(); await expect(rowMore(page, B)).toHaveAttribute('aria-expanded', 'false'); await expect(more).toHaveAttribute('aria-expanded', 'true');
    // Keyboard: moving focus out of the menu to another row's ⋯ closes it; Enter there opens that row's menu.
    await rowMore(page, B).focus(); await expect(menu(page)).toBeHidden(); await expect(more).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter'); await expect(menu(page)).toBeVisible(); await expect(rowMore(page, B)).toHaveAttribute('aria-expanded', 'true');
    await expect(menu(page).locator('[aria-expanded]')).toHaveCount(0);
    // An outside press closes it without opening anything.
    // S71-29: 옛 화면 안 머리 줄은 없다 — 맨 위 줄의 화면 이름(폰 앱 머리 줄 이름 · PC 맨 위 줄 위치 마지막 칸, 누를 것 없음).
    await press(page, page.locator(width < 761 ? '#appView > .mobile-shell-header [data-mobile-view-name]' : '.app-topline [data-topline-where] > li:last-child'), width);
    await expect(menu(page)).toBeHidden(); await expect(detail(page)).toBeHidden();
    // [복사] (the menu's first item, phone and PC) copies without opening the update, and closes the menu.
    { await press(page, more, width); await press(page, menu(page).getByRole('button', { name: '복사', exact: true }), width); await expect(more).toBeFocused(); }
    await expect(page.locator('#toast')).toHaveText('복사했습니다'); await expect(detail(page)).toBeHidden(); await expect(menu(page)).toBeHidden();
    expect(await page.evaluate(() => window.__copied.at(-1))).toBe('합성 교섭 결과 공유\n다음 회의 10/27');
    expect(await page.evaluate(() => window.__copied.length)).toBe(1);
    // The row itself still opens the update.
    await press(page, row, width);
    await expect(detail(page).locator('[data-basket-read-text]')).toBeVisible(); await expect(menu(page)).toBeHidden();
    expect(f.writes).toEqual([]); expect(f.posts).toEqual([]); expect(f.errors).toEqual([]);
  });

  test(`update row ⋯ items reuse the detail: 수정, 연결하기, 할 일 만들기 ${width}`, async ({ page }) => {
    const f = await fixture(page, width);
    // 수정: the detail opens in edit mode with the text focused.
    await choose(page, B, '수정', width);
    const text = detail(page).locator('[data-basket-text]');
    await expect(text).toBeVisible(); await expect(text).toBeFocused(); await expect(text).toHaveValue('합성 둘째 업데이트');
    await expect(detail(page).locator('[data-basket-save]')).toBeVisible(); await expect(detail(page).locator('[data-basket-read]')).toBeHidden();
    await press(page, detail(page).locator('[data-basket-cancel]'), width);
    await press(page, detail(page).locator('[data-basket-close]'), width);
    await expect(rowMore(page, B)).toBeVisible();
    // 연결하기: the detail opens with the link panel already open (the detail's own [연결하기]).
    await choose(page, B, '연결하기', width);
    await expect(detail(page).locator('[data-basket-manual]')).toBeVisible();
    await expect(detail(page).locator('[data-manual-pick="organization"]')).toBeVisible();
    await expect(detail(page).locator('[data-basket-read-actions]')).toBeHidden();
    await page.keyboard.press('Escape'); await expect(detail(page).locator('[data-basket-read-actions]')).toBeVisible();
    await press(page, detail(page).locator('[data-basket-close]'), width);
    // 할 일 만들기: the detail opens with the task form open, its title from the first line.
    await choose(page, A, '할 일로', width);
    await expect(detail(page).locator('[data-basket-manual]')).toBeVisible();
    await expect(detail(page).locator('[data-manual-task-title]')).toHaveValue('합성 교섭 결과 공유');
    await expect(detail(page).locator('[data-basket-read-actions]')).toBeHidden();
    expect(f.writes).toEqual([]); expect(f.posts).toEqual([]); expect(f.errors).toEqual([]);
  });

  test(`update row ⋯: 노트로 옮기기 asks first, 삭제 uses the detail's confirmation and server delete ${width}`, async ({ page }) => {
    const f = await fixture(page, width);
    // S48-28: each question is the shared small confirm (.kptu-ask); every message is kept.
    const asked = [];
    // [노트로](옛 노트로 옮기기): one question; cancel changes nothing and stays on the list.
    await choose(page, B, '노트로', width);
    asked.push(await answerAsk(page, false));
    expect(asked[0]).toBe('‘합성 둘째 업데이트’을(를) 노트로 옮길까요?');
    await expect(detail(page)).toBeHidden(); await expect(rowMore(page, B)).toBeFocused(); expect(f.writes).toEqual([]);
    // Accept: the detail's own move (first line as the title), then the note opens.
    await choose(page, B, '노트로', width);
    asked.push(await answerAsk(page, true));
    await expect(page.locator('#toast')).toHaveText('노트로 옮겼어요.');
    await expect(page.locator('#basketView')).toHaveAttribute('data-kind','note');
    await expectNoteTitle(page,'합성 둘째 업데이트');
    expect(f.writes).toHaveLength(1);
    expect(f.writes[0].query).toMatchObject({ id: 'eq.' + B, kind: 'eq.basket' }); expect(f.writes[0].body).toMatchObject({ kind: 'note', title: '합성 둘째 업데이트' });
    await closeNote(page);
    await openForget(page);
    await expect(page.locator(`[data-basket-row="${B}"]`)).toHaveCount(0);
    // 삭제: cancel keeps everything and returns focus to the ⋯.
    await choose(page, A, '삭제', width);
    asked.push(await answerAsk(page, false));
    await expect(rowMore(page, A)).toBeFocused(); expect(f.posts).toEqual([]);
    // Accept: the same wording as the detail's 삭제 (to the trash), one owner-RLS delete, the row leaves the list.
    await choose(page, A, '삭제', width);
    asked.push(await answerAsk(page, true));
    await expect(page.locator(`[data-basket-row="${A}"]`)).toHaveCount(0);
    const DELETE = '잊지 말기를 휴지통으로 옮길까요?\n첨부 파일 1개는 Drive에 그대로 남습니다.\n휴지통에서 되돌릴 수 있습니다.';
    expect(asked).toEqual(['‘합성 둘째 업데이트’을(를) 노트로 옮길까요?', '‘합성 둘째 업데이트’을(를) 노트로 옮길까요?', DELETE, DELETE]);
    expect(f.posts).toEqual([]);
    expect(f.writes.filter(w => w.method === 'DELETE').map(w => w.query.id)).toEqual(['eq.' + A]);
    await expect(page.locator('[data-undo-notice]')).toContainText('잊지 말기를 휴지통으로 옮겼어요.');
    await expect(detail(page)).toBeHidden(); await expect(page.locator(`[data-basket-row="${C}"]`)).toBeVisible();
    expect(f.errors).toEqual([]);
  });
}

// MU2-2 FORGET-보낼곳(2026-12-08 사용자 결정 "'할 일로'는 맨 위에 두고 나머지 보낼 곳을 하위 창으로"): 업데이트 줄 ⋯ [보낼 곳…] → 공용 고르기 창.
// 창 안 차례 [업무 노트에][일정으로][노트로][하루 기록으로][사업 보고로 옮기기](가족 기능 없는 계정 — [가족 노트에] 없음), ⋯ 바로 아래·화면 안·하단바 위.
// Esc·뒤로가기는 창만 닫고(아무것도 쓰지 않음, 초점은 ⋯), 창 안 항목은 메뉴에 있던 때와 같은 길([노트로]는 같은 질문·같은 PATCH).
for (const width of [390, 1280]) test(`update row ⋯ [보낼 곳…]: sub sheet items and order, Esc·Back close it, an item takes the same path ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  const more = rowMore(page, B);
  await press(page, more, width);
  await press(page, menu(page).getByRole('button', { name: '보낼 곳…', exact: true }), width);
  await expect(menu(page)).toBeHidden();
  await expect(sendSheet(page)).toBeVisible();
  await expect(sendSheet(page).locator('h2')).toHaveText('보낼 곳');
  await expect(sendSheet(page).locator('[data-nbx-send]')).toHaveText(['업무 노트에', '일정으로', '할 일로', '노트로', '하루 기록으로', '사업 보고로 옮기기']);
  await expect(sendSheet(page).locator('[data-nbx-send]').first()).toBeFocused();
  await expectChoiceAtButton(page, sendSheet(page), more); // 공용 고르기 창 기준: ⋯ 바로 아래(위)·화면 안·하단바 위·첫 줄 보임
  for (const b of await sendSheet(page).locator('[data-nbx-send]').all()) expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(36);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  // Esc: 창만 닫힘, 초점은 ⋯, 쓰기 없음.
  await page.keyboard.press('Escape');
  await expect(sendSheet(page)).toBeHidden(); await expect(more).toBeFocused(); await expect(detail(page)).toBeHidden();
  // 뒤로가기: 창만 닫고 잊지 말기 화면에 그대로.
  await press(page, more, width); await press(page, menu(page).getByRole('button', { name: '보낼 곳…', exact: true }), width);
  await expect(sendSheet(page)).toBeVisible();
  await page.goBack();
  await expect(sendSheet(page)).toBeHidden(); await expect(more).toBeVisible();
  await expect(page.locator('#basketView')).toBeVisible();
  expect(f.writes).toEqual([]);
  // [노트로]: 메뉴에 있던 때와 같은 질문 → 같은 서버 쓰기(kind 'note' PATCH 하나).
  await choose(page, B, '노트로', width);
  expect(await answerAsk(page, true)).toBe('‘합성 둘째 업데이트’을(를) 노트로 옮길까요?');
  await expect(page.locator('#toast')).toHaveText('노트로 옮겼어요.');
  expect(f.writes).toHaveLength(1);
  expect(f.writes[0].query).toMatchObject({ id: 'eq.' + B, kind: 'eq.basket' }); expect(f.writes[0].body).toMatchObject({ kind: 'note', title: '합성 둘째 업데이트' });
  expect(f.posts).toEqual([]); expect(f.errors).toEqual([]);
});

// STAB-E2E(10/30): the list's own re-read finishing while a row's ⋯ menu is open used to redraw the list and close the menu, so the
// item under the finger vanished (main 74705ccf, 390). The redraw keeps the menu open on the same update's new ⋯, items still work.
for (const width of [390, 1280]) test(`a list re-read that lands while the ⋯ menu is open keeps the menu and its items ${width}`, async ({ page }) => {
  const f = await fixture(page, width);
  const held = []; let holding = true;
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams;
    if (holding && r.request().method() === 'GET' && q.get('kind') === 'eq.basket' && !q.get('id')) { held.push(r); return; }
    return r.fallback();
  });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:basket-note-created')));
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await press(page, rowMore(page, A), width);
  await expect(menu(page)).toBeVisible();
  const first = menu(page).locator('button').first();
  await expect(first).toBeFocused();
  const oldMore = await rowMore(page, A).elementHandle();
  holding = false;
  for (const r of held.splice(0)) await r.fallback();
  // The list was drawn again (the pressed ⋯ is replaced by a new one), yet the menu stays open under it with focus on the same item.
  await expect.poll(() => oldMore.evaluate(el => el.isConnected)).toBe(false);
  await expect(page.locator(`[data-basket-row="${B}"]`)).toBeVisible();
  await expect(menu(page)).toBeVisible();
  await expect(rowMore(page, A)).toHaveAttribute('aria-expanded', 'true');
  await expect(first).toBeFocused();
  await press(page, menu(page).getByRole('button', { name: '삭제', exact: true }), width);
  await answerAsk(page, false);
  await expect(menu(page)).toBeHidden(); await expect(rowMore(page, A)).toBeFocused();
  expect(f.writes).toEqual([]); expect(f.posts).toEqual([]); expect(f.errors).toEqual([]);
});

// S71-58 FORGET-처리전만: 보류한(처리한) 업데이트는 목록에 없어 줄 ⋯ 메뉴도 없다(보류 해제는 상세 ⋯ 메뉴) — 옛 '보류 줄 메뉴' 시험은 지웠다.

// UI-뒤로가기겹규칙(S47-4): 줄 ⋯ 메뉴는 뒤로가기 기록 하나 — 뒤로가기 = 메뉴만 닫기(정리함에 그대로), 고른 항목(수정)이 연 상세는 뒤로 한 번에 목록.
test('업데이트 줄 ⋯ 메뉴: 뒤로가기 = 메뉴만 닫기, 메뉴로 연 상세는 뒤로 한 번 = 목록 412', async ({ page }) => {
  const f = await fixture(page, 412);
  await press(page, rowMore(page, A), 412);
  await expect(menu(page)).toBeVisible();
  await page.goBack();
  await expect(menu(page)).toBeHidden();
  await expect(page.locator(`[data-basket-row="${A}"]`)).toBeVisible();
  await expect(page).toHaveURL(/view=basket/);
  await choose(page, A, '수정', 412);
  await expect(detail(page)).toBeVisible();
  await page.goBack(); // 요청 4861번: ⋯ [수정]으로 연 수정 화면 = 읽던 그 글 위의 한 겹 — 뒤로 한 번 = 그 글 읽기, 한 번 더 = 목록
  await expect(detail(page)).toBeVisible();
  await expect(page.locator('[data-basket-read]')).toBeVisible();
  await page.goBack();
  await expect(detail(page)).toBeHidden();
  await expect(page.locator(`[data-basket-row="${A}"]`)).toBeVisible();
  await expect(page).toHaveURL(/view=basket/);
  expect(f.errors).toEqual([]);
});
