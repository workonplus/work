import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { notePreview, plainLines, noteCopyPayload } from '../../app/note-preview.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { expectNoteTitle } from './helpers/note-title.mjs';
import { noteTrash } from './helpers/note-trash.mjs';
import { closeNote } from './helpers/note-close.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { openNoteRowMenu } from './helpers/note-row-menu.mjs'; // C11: ⋯ 없는 기기는 줄 우클릭

// UI-노트메뉴정리: every note row has [복사] and [⋯] on its right; the ⋯ (list row and open note alike) holds 고정/고정 풀기 · 수정 ·
// (연결하기 · 바구니로 돌리기, open note only) · 삭제, and opens right under the pressed ⋯ (anchored-popup.js). The open note's head
// is one line "‹ 노트 … 제목 … [복사] [⋯]"; [수정]·[연결하기] are no longer buttons under the body. Rows show plain-letter previews
// without a repeated title, and a note with only attachments copies their file names.
// UI-모바일노트복사메뉴: on a phone (390) the row has no [복사] button; [복사] is the first item of the row's ⋯ menu (same copy, same notice)
// and the title, preview, date and state run right up to the ⋯ (the column under the ⋯ stays empty). PC (1280) is unchanged.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
async function fixture(page, width, { more = [] } = {}) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], writes = [], deletes = [];
  page.on('pageerror', e => errors.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 4).join(' | ')));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await openHome(page);
  const trash = await noteTrash(page, SB);
  await page.addInitScript(() => {});
  await page.evaluate(() => { window.__copied = []; const w = async text => { window.__copied.push(text); }; try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: w, write: async items => { for (const i of items) { const b = await i.getType('text/plain'); window.__copied.push(await b.text()); } } }, configurable: true }); } catch {} });
  const row = (id, title, raw_text, updated_at, extra = {}) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text, occurred_at: updated_at, created_at: updated_at, updated_at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, ...extra });
  const rows = [
    row('n-md', '정리 노트', '# 정리 노트\n\n## 쟁점\n\n- **기본급** 인상\n```\ncode line\n```\n[링크](https://example.com/a)', '2026-10-16T01:00:00Z'),
    row('n-plain', '평범한 노트', '둘째 줄 글', '2026-10-12T01:00:00Z'),
    row('n-file', '첨부 노트', '', '2026-10-10T01:00:00Z', { attachments: [{ drive_file_id: 'f1', file_name: '회의록.hwp', mime_type: 'application/x-hwp', size_bytes: 2048 }, { drive_file_id: 'f2', file_name: '표.xlsx', mime_type: 'application/vnd.ms-excel', size_bytes: 100 }] }),
    row('n-empty', '', '', '2026-10-01T01:00:00Z'),
    ...more.map(([id, at]) => row(id, '', '', at)),
  ];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const pick = x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'))
      && (!q.get('updated_at') || 'eq.' + x.updated_at === q.get('updated_at'))
      && (!q.has('metadata->>pinned_at') || (q.get('metadata->>pinned_at') === 'is.null' ? x.metadata.pinned_at == null : 'eq.' + x.metadata.pinned_at === q.get('metadata->>pinned_at')));
    if (req.method() === 'GET') { if (q.get('metadata')) return r.fulfill({ json: [] }); return r.fulfill({ json: rows.filter(pick).slice(Number(q.get('offset') || 0)) }); }
    if (req.method() === 'PATCH') { const body = req.postDataJSON(); writes.push({ query: Object.fromEntries(q), body }); const hit = rows.filter(pick); hit.forEach(x => Object.assign(x, body)); return r.fulfill({ json: hit }); }
    if (req.method() === 'DELETE') { const hit = rows.filter(pick); deletes.push(Object.fromEntries(q)); hit.forEach(x => { rows.splice(rows.indexOf(x), 1); trash.take(x, 0); }); return r.fulfill({ json: [] }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page,'note');
  await expect(page.locator('[data-note-row]')).toHaveCount(4 + more.length);
  return { rows, writes, deletes, errors };
}
const press = async (page, l, width) => { await expect(l).toBeVisible(); if (width < 761) await l.tap(); else await l.click(); };
const menu = page => page.locator('#noteDocMenu');
const rowMore = (page, id) => page.locator(`[data-note-row-more="${id}"]`);
// LIST-DRAG(요청 3658 ④, C11): 넓은 화면(PC 1280)은 줄 ⋯ 없이 줄 우클릭 — 같은 메뉴. ⋯ 자리·모양 시험은 ⋯가 있는 폰(390)에서만.
const openRow = (page, id, width) => openNoteRowMenu(page, id, { width });
const copied = page => page.evaluate(() => window.__copied.at(-1));
// Copies a list row's note: 17:45 ③ the row has no [복사] icon on any width — [복사] is in its ⋯ menu (after [선택]).
async function copyRow(page, id, width) {
  await openRow(page, id, width);
  // NOTE-탐색기 (11:01 결정): [선택] is the first item, then 복사.
  await expect(menu(page).locator('button').nth(1)).toHaveText('복사');
  await press(page, menu(page).getByRole('button', { name: '복사', exact: true }), width);
  await expect(menu(page)).toBeHidden();
}

test('preview helpers: plain letters, no repeated title, file-name copy', () => {
  expect(plainLines('# 제목\n\n- **굵게** 와 `코드`\n> 인용\n---\n```js\nlet a\n```\n| a | b |\n| --- | --- |\n| 1 | 2 |\n[링크](https://x.y) ![그림](a.png)')).toEqual(['제목', '굵게 와 코드', '인용', 'let a', 'a · b', '1 · 2', '링크 그림']);
  expect(notePreview({ title: '정리', raw_text: '# 정리\n\n본문 글' })).toEqual({ shown: '정리', preview: '본문 글' });
  expect(notePreview({ title: '', raw_text: '## 첫 줄\n둘째' })).toEqual({ shown: '첫 줄', preview: '둘째' });
  expect(notePreview({ title: '다른 제목', raw_text: '본문 하나' })).toEqual({ shown: '다른 제목', preview: '본문 하나' });
  expect(notePreview({ title: '', raw_text: '' })).toEqual({ shown: '노트', preview: '' });
  expect(noteCopyPayload({ title: '첨부', raw_text: '', attachments: [{ file_name: 'a.hwp' }, { file_name: 'b.pdf' }] })).toMatchObject({ text: 'a.hwp\nb.pdf', done: '첨부 이름을 복사했습니다' });
  expect(noteCopyPayload({ title: '', raw_text: '', attachments: [] })).toBeNull();
});

for (const width of [390, 1280]) {
  if (width < 761) test(`list row ⋯: items and order, opens under the pressed ⋯, Esc and outside press close ${width}`, async ({ page }, info) => {
    const f = await fixture(page, width);
    const more = rowMore(page, 'n-plain');
    const mb = await more.boundingBox();
    // 줄 끝 ⋯ 는 눈에 보이는 폭을 줄이되(세로 점, 32px) 누르는 자리(::after)는 손가락 크기(≥44) 그대로다.
    const hit = await more.evaluate(el => { const a = getComputedStyle(el, '::after'); return { w: el.getBoundingClientRect().width + Math.abs(parseFloat(a.left)||0) + Math.abs(parseFloat(a.right)||0), h: parseFloat(a.height)||el.getBoundingClientRect().height }; });
    expect(mb.width).toBeGreaterThanOrEqual(28); expect(hit.w).toBeGreaterThanOrEqual(44); expect(mb.height).toBeGreaterThanOrEqual(44);
    // [복사] sits left of [⋯], both on the right side of the row.
    const rb = await page.locator('[data-note-row="n-plain"]').boundingBox(); expect(mb.x + mb.width).toBeGreaterThan(rb.x + rb.width - 8);
    await expect(page.locator('[data-note-row-copy]')).toHaveCount(0);
    await press(page, more, width);
    await expect(menu(page)).toBeVisible(); await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(menu(page).locator('button')).toHaveText(['선택', '복사', '고정', '즐겨찾기', '폴더로 옮기기', '수정', '공유…', '알림 걸기…', '서식으로 저장', '일기로 보내기', '삭제']);
    const m = await menu(page).boundingBox();
    expect(m.y).toBeGreaterThanOrEqual(mb.y + mb.height - 1); expect(m.y - (mb.y + mb.height)).toBeLessThanOrEqual(12);
    expect(m.x).toBeGreaterThanOrEqual(0); expect(m.x + m.width).toBeLessThanOrEqual(width);
    expect(m.x).toBeLessThanOrEqual(mb.x + mb.width); expect(m.x + m.width).toBeGreaterThanOrEqual(mb.x);
    await expect(menu(page).locator('button').first()).toBeFocused();
    await page.screenshot({ path: info.outputPath(`note-row-menu-${width}.png`) });
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden(); await expect(more).toBeFocused(); await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('[data-note-detail]')).toBeHidden();
    // Outside press closes it without opening anything (STD-메뉴바깥닫기 C8: 다른 노트 줄을 눌러도 메뉴만 닫히고 그 노트는 열리지 않는다).
    await press(page, more, width); await expect(menu(page)).toBeVisible();
    await press(page, page.locator('[data-note-row="n-md"]'), width);
    await expect(menu(page)).toBeHidden(); await expect(page.locator('[data-note-detail]')).toBeHidden();
    await page.waitForTimeout(500); await expect(page.locator('[data-note-detail]')).toBeHidden();
    // A second ⋯ moves the menu; the first one is closed.
    await press(page, more, width); await press(page, rowMore(page, 'n-md'), width);
    await expect(menu(page)).toBeVisible(); await expect(more).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Escape');
    expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
  });

  test(`list row ⋯: pin and unpin, edit opens the edit view, delete goes to the trash at once with undo ${width}`, async ({ page }) => {
    const f = await fixture(page, width);
    // 고정 → on top; the menu then says 고정 풀기.
    await openRow(page, 'n-plain', width); await press(page, menu(page).getByRole('button', { name: '고정', exact: true }), width);
    await expect(page.locator('#toast')).toHaveText('노트를 맨 위에 고정했어요.');
    await expect.poll(() => f.writes.length).toBe(1); // UI-바로반영(이슈 3885): 화면이 먼저, 서버 쓰기는 뒤에서
    expect(Object.keys(f.writes[0].body)).toEqual(['metadata']);
    expect(await page.locator('[data-note-row] .basket-title-text').first().textContent()).toBe('평범한 노트');
    await expect(page.locator('[data-note-row="n-plain"] [data-note-pinned]')).toBeVisible();
    await expect(page.locator('[data-note-detail]')).toBeHidden();
    await openRow(page, 'n-plain', width);
    await expect(menu(page).locator('button').nth(2)).toHaveText('고정 풀기');
    await press(page, menu(page).getByRole('button', { name: '고정 풀기', exact: true }), width);
    await expect(page.locator('#toast')).toHaveText('고정을 풀었어요.');
    await expect.poll(() => f.writes.length).toBe(2);
    expect(f.writes[1].body.metadata).toEqual({});
    // 수정 → that note's edit view.
    await openRow(page, 'n-md', width); await press(page, menu(page).getByRole('button', { name: '수정', exact: true }), width);
    await expect(page.locator('[data-note-editor]')).toBeVisible(); await expect(page.locator('[data-note-title-input]')).toHaveValue('정리 노트');
    await press(page, page.locator('[data-note-cancel]'), width); await closeNote(page);
    // 삭제 → K1 한 규칙(LIST-DRAG 요청 3658 ⑤): Delete 키와 같은 길 — 묻지 않고 휴지통, 알림에 [되돌리기].
    await openRow(page, 'n-plain', width); await press(page, menu(page).getByRole('button', { name: '삭제', exact: true }), width);
    await expect(page.locator('.kptu-ask-text')).toHaveCount(0);
    await expect(page.locator('[data-note-row="n-plain"]')).toHaveCount(0);
    expect(f.deletes).toHaveLength(1); expect(f.deletes[0]).toMatchObject({ id: 'eq.n-plain' });
    await expect(page.locator('[data-undo-notice]')).toContainText('노트를 휴지통으로 옮겼어요.');
    expect(f.errors).toEqual([]);
  });

  test(`open note: one head line 제목 … 복사 ⋯ (no back button), no [수정][연결하기] under the body, they are in the ⋯ ${width}`, async ({ page }, info) => {
    const f = await fixture(page, width);
    await press(page, page.locator('[data-note-row="n-md"]'), width);
    const detail = page.locator('[data-note-detail]');
    await expectNoteTitle(page,'정리 노트');
    await expect(detail.locator('[data-note-close]')).toHaveCount(0);
    const title = width<761 ? await detail.locator('[data-note-read-title]').boundingBox() : null;
    const copy = await detail.locator('[data-note-telegram]').boundingBox(), more = await detail.locator('[data-note-more]').boundingBox();
    // One line: the same top band, left to right title · copy · ⋯.
    if (title) { expect(Math.abs((title.y + title.height / 2) - (copy.y + copy.height / 2))).toBeLessThanOrEqual(12); expect(title.x + title.width).toBeLessThanOrEqual(copy.x + 1); }
    expect(copy.x + copy.width).toBeLessThanOrEqual(more.x + 1);
    const dbox = await detail.boundingBox(); expect(more.x + more.width).toBeGreaterThan(dbox.x + dbox.width - 8);
    // The ⋯ has no frame; the old corner box ⋯ with a border is gone and nothing sits below the body.
    expect(await detail.locator('[data-note-more]').evaluate(el => { const s = getComputedStyle(el); return [s.borderTopWidth, s.borderLeftWidth, s.backgroundColor]; })).toEqual(['0px', '0px', 'rgba(0, 0, 0, 0)']);
    await expect(detail.locator('[data-note-read-actions]')).toHaveCount(0);
    for (const name of ['수정', '연결하기']) await expect(detail.getByRole('button', { name, exact: true })).toHaveCount(0);
    // 연결은 본문 아래 '연결' 줄이 맡는다(정보 줄의 '연결 없음' 글자는 없다).
    await expect(detail.locator('[data-note-links] [data-link-add]')).toBeVisible();
    await expect(detail.locator('[data-note-meta]')).not.toContainText('연결 없음');
    await press(page, detail.locator('[data-note-more]'), width);
    // NOTE-링크원문: 이 노트 본문에는 https 링크가 있어 [원문 가져오기]도 보인다(링크 없는 노트에는 없음 — note-link-import.spec.mjs).
    await expect(menu(page).locator('button')).toHaveText(['고정', '즐겨찾기', '폴더로 옮기기', '수정', '원문 가져오기', '연결하기', '잊지 말기로 돌리기', '공유…', '알림 걸기…', '서식으로 저장', '일기로 보내기', '삭제']);
    const mm = await menu(page).boundingBox();
    expect(mm.y).toBeGreaterThanOrEqual(more.y + more.height - 1); expect(mm.x + mm.width).toBeLessThanOrEqual(width);
    await page.screenshot({ path: info.outputPath(`note-detail-menu-${width}.png`) });
    await page.keyboard.press('Escape');
    await expect(menu(page)).toBeHidden(); await expect(detail.locator('[data-note-more]')).toBeFocused(); await expect(detail).toBeVisible();
    // 연결하기 in the ⋯ opens the link form; closing it returns to the ⋯.
    await press(page, detail.locator('[data-note-more]'), width); await press(page, menu(page).getByRole('button', { name: '연결하기', exact: true }), width);
    await expect(detail.locator('[data-manual-link]')).toBeVisible();
    await page.keyboard.press('Escape'); await expect(detail.locator('[data-manual-link]')).toHaveCount(0);
    await expect(detail.locator('[data-note-more]')).toBeFocused();
    // 수정 in the ⋯ opens the edit view and the head's copy/⋯ give way to the edit buttons.
    await press(page, detail.locator('[data-note-more]'), width); await press(page, menu(page).getByRole('button', { name: '수정', exact: true }), width);
    await expect(detail.locator('[data-note-editor]')).toBeVisible(); await expect(detail.locator('[data-note-more]')).toBeHidden();
    // [취소][저장] 줄은 편집기(서식 줄·본문)가 다 선 뒤에 한 번 보인다 — 늦게 선 편집기가 줄을 아래로 밀어 [취소]를 누른 손이 본문에 닿던 흔들림(1/200).
    await expect(detail.locator('[data-note-cancel]')).toBeVisible();
    expect(await detail.locator('[data-note-editor] [role="toolbar"]').count()).toBeGreaterThan(0);
    await press(page, detail.locator('[data-note-cancel]'), width); await expect(detail.locator('[data-note-more]')).toBeVisible();
    // 삭제 from the open note goes back to the list — 묻지 않고 휴지통 + [되돌리기](K1, LIST-DRAG 요청 3658 ⑤).
    await press(page, detail.locator('[data-note-more]'), width); await press(page, menu(page).getByRole('button', { name: '삭제', exact: true }), width);
    await expect(page.locator('.kptu-ask-text')).toHaveCount(0);
    await expect(page.locator('[data-undo-notice]')).toContainText('휴지통');
    await expect(detail).toBeHidden(); await expect(page.locator('[data-note-row="n-md"]')).toHaveCount(0);
    expect(f.deletes).toHaveLength(1);
    expect(f.errors).toEqual([]);
  });

  test(`rows: plain preview without marks or a repeated title, and attachment-only notes copy their file names ${width}`, async ({ page }) => {
    const f = await fixture(page, width);
    const preview = id => page.locator(`[data-note-row="${id}"] .basket-preview`);
    // NOTE-탐색기 ②: a note row is one line (title + date), no preview.
    await expect(preview('n-md')).toHaveCount(0);
    await expect(preview('n-plain')).toHaveCount(0);
    // Attachment-only note: the copy icon is there and copies the file names; an empty note has none.
    await expect(page.locator('[data-note-row-copy]')).toHaveCount(0);
    await copyRow(page, 'n-file', width);
    await expect(page.locator('#toast')).toHaveText('첨부 이름을 복사했습니다');
    expect(await copied(page)).toBe('회의록.hwp\n표.xlsx');
    // A note with nothing to copy has no 복사 item on a phone either; the ⋯ keeps the other items.
    await openRow(page, 'n-empty', width);
    await expect(menu(page).getByRole('button', { name: '복사', exact: true })).toHaveCount(0);
    await expect(menu(page).locator('button').nth(1)).toHaveText('고정');
    await page.keyboard.press('Escape'); await expect(menu(page)).toBeHidden();
    // Text notes copy as before (title first line, 텔레그램 conversion).
    await copyRow(page, 'n-plain', width);
    await expect(page.locator('#toast')).toHaveText('복사했습니다');
    expect(await copied(page)).toBe('평범한 노트\n\n둘째 줄 글');
    // A copy from the phone menu opens nothing and writes nothing.
    await expect(page.locator('[data-note-detail]')).toBeHidden();
    // The row's right side never covers the title text: row text keeps clear of the icons.
    if (width < 761) { const t = await page.locator('[data-note-row="n-plain"] .basket-title-text').boundingBox(), mo = await rowMore(page, 'n-plain').boundingBox(); expect(t.x + t.width).toBeLessThanOrEqual(mo.x + 1); }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
  });
}

// UI-모바일노트복사메뉴 measurement: on the phone the title runs to the ⋯ (the old [복사] place is used), the preview/date/state stay left of the
// ⋯ column (nothing under the ⋯), and the menu's 복사 is the same copy; on PC the title still stops before [복사] and the button is visible.
for (const width of [390]) { // ⋯가 있는 폰만(PC 1280은 C11 — ⋯ 없음, 줄 우클릭 메뉴 [복사]는 위 copyRow가 본다)
  test(`list row: title width, no [복사] icon, 복사 in the ⋯ after 선택 ${width}`, async ({ page }) => {
    const f = await fixture(page, width);
    const id = 'n-md', row = page.locator(`[data-note-row="${id}"]`), more = rowMore(page, id), copy = page.locator(`[data-note-row-copy="${id}"]`);
    const rb = await row.boundingBox(), mb = await more.boundingBox();
    const parts = {};
    for (const [k, sel] of [['title', '.basket-title'], ['text', '.basket-title-text'], ['preview', '.basket-preview'], ['time', 'time'], ['state', '.note-row-chips, > span:last-child']]) {
      const l = row.locator(sel).first(); if (await l.count()) parts[k] = await l.boundingBox();
    }
    expect(Object.keys(parts)).toEqual(expect.arrayContaining(['title', 'text', 'time']));
    {
      await expect(copy).toHaveCount(0); await expect(page.locator('[data-note-row-copy]:visible')).toHaveCount(0);
      // NOTE-탐색기 ②: one line — the title and the date (right after it) stop at the ⋯'s left edge, on the ⋯'s line.
      expect(parts.title.x + parts.title.width).toBeLessThanOrEqual(parts.time.x + 1);
      expect(parts.time.x + parts.time.width).toBeLessThanOrEqual(mb.x + 1);
      expect(Math.abs((parts.time.y + parts.time.height / 2) - (mb.y + mb.height / 2))).toBeLessThan(12);
      expect(parts.preview).toBeUndefined();
      // The phone menu's 복사 is the PC button's copy: same text, same notice ([선택] comes first).
      await press(page, more, width); await expect(menu(page).locator('button').nth(1)).toHaveText('복사');
      await press(page, menu(page).getByRole('button', { name: '복사', exact: true }), width);
      await expect(page.locator('#toast')).toHaveText('복사했습니다');
      expect((await copied(page)).startsWith('정리 노트')).toBe(true);
      expect(await page.evaluate(() => window.__copied.length)).toBe(1);
      await expect(page.locator('[data-note-detail]')).toBeHidden();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(f.writes).toEqual([]); expect(f.errors).toEqual([]);
  });
}

test('PC: the row menu (right-click, C11 — no ⋯) stays inside the window when there is no room below', async ({ page }) => {
  // S70-05: 이 시험의 전제는 '⋯ 아래에는 자리가 없고 위에는 메뉴가 다 들어감'이다. 노트 4개만으로는 위쪽 입력칸 높이(화면 위 여백)에 따라
  // 마지막 줄 ⋯ 위 자리가 메뉴보다 몇 px 모자랄 수 있어(그때는 공용 placeAnchored가 의도대로 줄 위에 조금 겹쳐 띄움), 줄을 더 두고
  // 맨 아래까지 넘겨 마지막 줄 ⋯가 창 아래쪽에 오게 한 뒤 연다(더한 줄은 n-empty와 같은 빈 노트 — 메뉴 높이가 같다).
  const f = await fixture(page, 1280, { more: [['n-old1', '2026-09-03T01:00:00Z'], ['n-old2', '2026-09-02T01:00:00Z'], ['n-old3', '2026-09-01T01:00:00Z']] });
  await page.setViewportSize({ width: 1280, height: 420 });
  const more = page.locator('[data-note-row="n-old3"]');
  // TEST-옮기기창굴리기안정화: 창 높이를 900→420으로 바꾼 직후에는 손짓 칸(gesture-fill.js, 이 시험은 hasTouch라 켜짐)이 아직 900 기준
  // 높이(min-height)라 문서가 잠깐 길다(350px 남짓). 칸은 resize 다음 그림 차례(rAF)에 다시 재므로, 그 사이에 맨 아래로 넘기면 옛 긴 문서의
  // 맨 아래로 가서 마지막 줄 ⋯가 화면 위쪽(CI에서 아래 361px 남음)에 놓여 전제가 깨졌다. 전제(⋯ 아래 자리 없음)가 설 때까지 '맨 아래로 넘기기 →
  // 자리 재기'를 되풀이한다(시간이 아니라 화면 상태를 기다림. 칸이 끝내 줄지 않으면 여기서 깨진다).
  await expect.poll(async () => {
    await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
    const pre = await more.boundingBox();
    return pre && pre.y >= 0 ? 420 - (pre.y + pre.height) : 999;
  }, { message: '아래에는 메뉴가 들어갈 자리가 없다(전제)' }).toBeLessThan(200);
  await expect(rowMore(page, 'n-old3')).toHaveCount(0);
  const mb = await more.boundingBox();
  await more.click({ button: 'right', position: { x: 8, y: 8 } });
  await expect(menu(page)).toBeVisible();
  const m = await menu(page).boundingBox();
  expect(m.y).toBeLessThan(mb.y + 8); // 누른 자리 아래로는 자리가 없어 위쪽으로 열림
  expect(m.y + m.height).toBeLessThanOrEqual(420); expect(m.y).toBeGreaterThanOrEqual(0);
  expect(f.errors).toEqual([]);
});
