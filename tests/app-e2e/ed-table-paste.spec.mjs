// NOTE-표붙여넣기 (요청 4526): letters that hold a table (a markdown table, or columns kept apart by tabs) pasted into the
// editor become its own table. The same editor part writes notes and the day's record, so the editor page covers both; the last
// tests paste into a real note, save it and open it again. Made-up data only. PC 1280 and phone 412.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {noteMenuAction} from './helpers/note-menu.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';
import {noteField} from './helpers/note-editor.mjs';

const url = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const SIZES = [{name: 'PC 1280', width: 1280, height: 900}, {name: '폰 412', width: 412, height: 900}];
const open = async (page, size, query = '') => {
  await page.setViewportSize({width: size.width, height: size.height});
  await page.goto(url + query);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  const box = page.getByRole('textbox', {name: '본문'});
  await box.click();
  return box;
};
const paste = (page, data, target = '.ed-input') => page.evaluate(([d, sel]) => {
  const t = new DataTransfer(); for (const [k, v] of Object.entries(d)) if (v) t.setData(k, v);
  document.querySelector(sel).dispatchEvent(new ClipboardEvent('paste', {clipboardData: t, bubbles: true, cancelable: true}));
}, [data, target]);
const grid = table => table.locator('tr').evaluateAll(rows => rows.map(r => [...r.children].map(c => c.textContent.trim())));
const undo = page => page.locator('.ed-input').press('Control+z');
const TABLE = '표 앞 글\n| 계열 | 주체 | 비고 |\n|:--|:--:|--:|\n| 가 | **굵게** | [글](https://ok.example/) |\n| 나 \\| 다 | 2 |\n표 뒤 글';

for (const size of SIZES) {
  test(`표 붙여 넣기: 마크다운 표 → 노트 표, 앞뒤 글은 글, 정렬·굵게·링크·모자란 칸, 되돌리기 한 번에 글자로 (${size.name})`, async ({page}) => {
    const box = await open(page, size);
    await paste(page, {'text/plain': TABLE});
    const table = box.locator('table');
    await expect(table).toHaveCount(1);
    expect(await grid(table)).toEqual([['계열', '주체', '비고'], ['가', '굵게', '글'], ['나 | 다', '2', '']]);
    await expect(table.locator('th')).toHaveCount(3);
    await expect(table.locator('td strong')).toHaveText('굵게');
    await expect(table.locator('td a')).toHaveText('글');
    await expect(table.locator('tr').nth(1).locator('td').nth(1).locator('p')).toHaveCSS('text-align', 'center');
    await expect(table.locator('tr').nth(1).locator('td').nth(2).locator('p')).toHaveCSS('text-align', 'right');
    await expect(box.locator('> p').filter({hasText: '표 앞 글'})).toHaveCount(1);
    await expect(box.locator('> p').filter({hasText: '표 뒤 글'})).toHaveCount(1);
    await expect(box).not.toContainText('|:--');
    // The table never makes the page wider than the screen.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    // One undo: the pasted letters, as they were.
    await undo(page);
    await expect(box.locator('table')).toHaveCount(0);
    await expect(box).toContainText('| 계열 | 주체 | 비고 |');
    await expect(box).toContainText('|:--|:--:|--:|');
    // One more: before the paste.
    await undo(page);
    await expect(box).not.toContainText('계열');
  });

  test(`표 붙여 넣기: 탭으로 나뉜 표(엑셀 복사) → 표, 둘레 글은 쓴 그대로 (${size.name})`, async ({page}) => {
    const box = await open(page, size);
    await paste(page, {'text/plain': '1. 앞 줄\n이름\t수량\t값\n가\t1\t10\n나\t2\n끝 줄'});
    const table = box.locator('table');
    await expect(table).toHaveCount(1);
    expect(await grid(table)).toEqual([['이름', '수량', '값'], ['가', '1', '10'], ['나', '2', '']]);
    await expect(box.locator('ol,ul')).toHaveCount(0);
    await expect(box.locator('> p').filter({hasText: '1. 앞 줄'})).toHaveCount(1);
    await expect(page.locator('.ed-note')).toContainText('표로 바꿨어요');
    await undo(page);
    await expect(box.locator('table')).toHaveCount(0);
    await expect(box).toContainText('1. 앞 줄');
  });

  test(`표 붙여 넣기: 표가 여럿, 줄마다 빈 줄이 낀 복사, 제목·굵게·목록도 함께, #글자는 글자 그대로 (${size.name})`, async ({page}) => {
    const box = await open(page, size);
    await paste(page, {'text/plain': '# 제목\n\n**굵게** 글\n\n- 하나\n- 둘\n\n#태그아님\n\n| 가 | 나 |\n\n|---|---|\n\n| 1 | 2 |\n\n사이 글\n\n| 다 | 라 |\n|-|-|\n| 3 | 4 |'});
    await expect(box.locator('table')).toHaveCount(2);
    expect(await grid(box.locator('table').first())).toEqual([['가', '나'], ['1', '2']]);
    expect(await grid(box.locator('table').nth(1))).toEqual([['다', '라'], ['3', '4']]);
    await expect(box.locator('h1,h2,h3').first()).toHaveText('제목');
    await expect(box.locator('> p strong')).toHaveText('굵게');
    await expect(box.locator('ul li')).toHaveCount(2);
    await expect(box.locator('> p').filter({hasText: '#태그아님'})).toHaveCount(1);
    await expect(box.locator('> p').filter({hasText: '사이 글'})).toHaveCount(1);
  });

  test(`표 붙여 넣기: 폰 복사(같은 글자를 감싼 서식)와 폰 키보드 클립보드 줄도 표로 (${size.name})`, async ({page}) => {
    const box = await open(page, size);
    const text = '| 가 | 나 |\n|:-:|:-:|\n| 1 | 2 |';
    await paste(page, {'text/html': '<meta charset="utf-8"><div><span>| 가 | 나 |</span></div><div><span>|:-:|:-:|</span></div><div><span>| 1 | 2 |</span></div>', 'text/plain': text});
    await expect(box.locator('table')).toHaveCount(1);
    expect(await grid(box.locator('table'))).toEqual([['가', '나'], ['1', '2']]);
    await undo(page); await undo(page);
    await expect(box.locator('table')).toHaveCount(0);
    await page.locator('.ed-input').focus();
    await page.evaluate(t => {
      document.querySelector('.ed-input').dispatchEvent(new InputEvent('beforeinput', {inputType: 'insertText', data: t, bubbles: true, cancelable: true}));
    }, '이름\t값\n가\t1');
    await expect(box.locator('table')).toHaveCount(1);
    expect(await grid(box.locator('table'))).toEqual([['이름', '값'], ['가', '1']]);
  });

  test(`표 붙여 넣기: 서식 있는 복사에 진짜 표가 있으면 그 표 그대로 (${size.name})`, async ({page}) => {
    const box = await open(page, size);
    await paste(page, {'text/html': '<table><tr><td>이름</td><td>값</td></tr><tr><td>가</td><td>**1**</td></tr></table>', 'text/plain': '이름\t값\n가\t**1**'});
    await expect(box.locator('table')).toHaveCount(1);
    expect(await grid(box.locator('table'))).toEqual([['이름', '값'], ['가', '**1**']]);
    await expect(page.locator('.ed-note')).toBeHidden();
  });

  test(`표 붙여 넣기: 코드 칸 안에서는 글자 그대로, 붙인 글 속 코드 칸의 표도 그대로 (${size.name})`, async ({page}) => {
    const code = {type: 'doc', content: [{type: 'code_block', content: [{type: 'text', text: 'x'}]}]};
    const box = await open(page, size, `?doc=${encodeURIComponent(JSON.stringify({v: 'ed1', doc: code}))}`);
    await box.locator('pre').click();
    await paste(page, {'text/plain': '| 가 | 나 |\n|---|---|\n| 1 | 2 |'});
    await expect(box.locator('pre')).toContainText('|---|---|');
    await expect(box.locator('table')).toHaveCount(0);
    const plain = await open(page, size);
    await paste(page, {'text/plain': '```\n| 가 | 나 |\n|:-:|:-:|\n| 1 | 2 |\n```\n\n이름\t값\n가\t1'});
    await expect(plain.locator('pre')).toContainText('|:-:|:-:|');
    await expect(plain.locator('table')).toHaveCount(1);
    expect(await grid(plain.locator('table'))).toEqual([['이름', '값'], ['가', '1']]);
  });

  test(`표 붙여 넣기: 표 칸 안에 붙이면 표 안에 표를 만들지 않음 (${size.name})`, async ({page}) => {
    const box = await open(page, size);
    await paste(page, {'text/plain': '| 가 | 나 |\n|---|---|\n| 1 | 2 |'});
    await expect(box.locator('table')).toHaveCount(1);
    await box.locator('td').first().click();
    await paste(page, {'text/plain': '| 안 | 쪽 |\n|---|---|\n| **3** | 4 |'});
    await expect(box.locator('td').first()).toContainText('안 | 쪽');
    await expect(box.locator('td').first().locator('strong')).toHaveText('3');
    await expect(box.locator('table')).toHaveCount(1);
    await expect(box.locator('table table')).toHaveCount(0);
    await expect(box.locator('tr')).toHaveCount(2);
    // A tab table in a cell: letters as pasted, still one table.
    await box.locator('td').nth(1).click();
    await paste(page, {'text/plain': '이름\t값\n가\t1'});
    await expect(box.locator('td').nth(1)).toContainText('이름');
    await expect(box.locator('table')).toHaveCount(1);
    await expect(box.locator('tr')).toHaveCount(2);
  });

  test(`표 붙여 넣기: 아주 큰 표 — 한도 안은 줄을 잃지 않고, 넘으면 글자 그대로 (${size.name})`, async ({page}) => {
    const box = await open(page, size);
    const rows = n => Array.from({length: n}, (_, i) => `| ${i} | 값${i} | 끝${i} |`).join('\n');
    await paste(page, {'text/plain': `| 번호 | 값 | 끝 |\n|---|---|---|\n${rows(300)}`});
    await expect(box.locator('table')).toHaveCount(1);
    await expect(box.locator('table tr')).toHaveCount(301);
    await expect(box.locator('table tr').last()).toContainText('끝299');
    expect(await page.evaluate(() => window.ed.getValue().doc.content.find(n => n.type === 'table').content.length)).toBe(301);
    await undo(page); await undo(page);
    await paste(page, {'text/plain': `| 번호 | 값 | 끝 |\n|:-:|:-:|:-:|\n${rows(700)}`});
    await expect(page.locator('.ed-note')).toContainText('표가 너무 커서 글자 그대로 붙였어요');
    await expect(box.locator('table')).toHaveCount(0);
    await expect(box).toContainText('| 699 | 값699 | 끝699 |');
  });

  test(`표 붙여 넣기: 저장한 모양을 다시 열어도 표 그대로 (${size.name})`, async ({page}) => {
    const box = await open(page, size);
    await paste(page, {'text/plain': TABLE});
    await expect(box.locator('table')).toHaveCount(1);
    const saved = await page.evaluate(() => window.ed.getValue());
    const again = await open(page, size, `?doc=${encodeURIComponent(JSON.stringify(saved))}`);
    expect(await grid(again.locator('table'))).toEqual([['계열', '주체', '비고'], ['가', '굵게', '글'], ['나 | 다', '2', '']]);
    await expect(again.locator('tr').nth(1).locator('td').nth(1).locator('p')).toHaveCSS('text-align', 'center');
    expect(await page.evaluate(() => window.plain())).toContain('계열 | 주체 | 비고');
  });
}

// ── a real note: paste, save, open again ──
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
async function toNotes(page) {
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await expect(page.locator('[data-basket-row="m-one"]')).toBeVisible();
  await chooseBasketKind(page, 'note');
}
async function noteScreen(page) {
  const at = '2026-10-20T01:00:00Z';
  const row = (id, kind, title, raw_text) => ({id, workspace_id: 'w', kind, title, raw_text, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}});
  const rows = [row('n-table', 'note', '합성 표 노트', '첫 줄'), row('m-one', 'basket', null, '2026.10.21. 14:30 합성지부 통화\n통화 내용 첫 줄')];
  const writes = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    const pick = row => (!q.get('kind') || 'eq.' + row.kind === q.get('kind')) && (!q.get('id') || 'eq.' + row.id === q.get('id')) && (!q.get('workspace_id') || 'eq.' + row.workspace_id === q.get('workspace_id')) && (!q.get('updated_at') || 'eq.' + row.updated_at === q.get('updated_at'));
    if (req.method() === 'GET') { if (q.get('metadata')) return r.fulfill({json: []}); return r.fulfill({json: rows.filter(pick).slice(Number(q.get('offset') || 0))}); }
    if (req.method() === 'PATCH') {
      const body = req.postDataJSON(); writes.push(body);
      const hit = rows.filter(pick); for (const row of hit) Object.assign(row, body);
      return r.fulfill({json: hit.map(x => structuredClone(x))});
    }
    return r.fulfill({status: 500, json: {}});
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; if (!q.has('note_id')) return r.fallback(); return r.fulfill({json: []}); });
  await toNotes(page);
  return {rows, writes, errors};
}
const openNote = async page => { await page.locator('[data-note-host] [data-note-row]').filter({hasText: '합성 표 노트'}).click(); return page.locator('[data-note-detail]'); };

for (const size of SIZES) {
  test(`표 붙여 넣기: 노트에 붙이고 저장 → 다시 열어도 표 (${size.name})`, async ({page}) => {
    await page.setViewportSize({width: size.width, height: size.height});
    const f = await noteScreen(page);
    await openNote(page);
    await noteMenuAction(page, 'data-note-edit');
    const field = noteField(page);
    await field.click();
    await page.keyboard.press('Control+End');
    await paste(page, {'text/plain': '\n| 계열 | 주체 |\n|:--:|:--:|\n| 가 | 1 |\n| 나 | 2 |'}, '[data-note-detail] [data-note-body-field] .ProseMirror');
    await expect(field.locator('table')).toHaveCount(1);
    expect(await grid(field.locator('table'))).toEqual([['계열', '주체'], ['가', '1'], ['나', '2']]);
    await page.keyboard.press('Control+Enter');
    await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
    expect(f.writes).toHaveLength(1);
    expect(f.writes[0].raw_text).toContain('계열 | 주체');
    expect(JSON.stringify(f.writes[0])).toContain('"table_header"');
    // Read view after the save.
    const detail = page.locator('[data-note-detail]');
    await expect(detail.locator('table')).toHaveCount(1);
    await expect(detail.locator('table tr')).toHaveCount(3);
    // Leave the notes screen and come back: the note opens again from the saved copy.
    await page.evaluate(() => window.KPTURouter.go('home'));
    await expect(page.locator('#basketView')).toBeHidden();
    await page.evaluate(() => window.KPTURouter.go('basket'));
    const memo = page.locator('[data-basket-row="m-one"]'), listed = page.locator('[data-note-host] [data-note-row]').filter({hasText: '합성 표 노트'});
    await expect(memo.or(listed).first()).toBeVisible();
    if (await memo.isVisible()) await chooseBasketKind(page, 'note');
    const again = await openNote(page);
    await expect(again.locator('table')).toHaveCount(1);
    expect(await grid(again.locator('table'))).toEqual([['계열', '주체'], ['가', '1'], ['나', '2']]);
    await noteMenuAction(page, 'data-note-edit');
    await expect(noteField(page).locator('table tr')).toHaveCount(3);
    expect(f.errors).toEqual([]);
  });
}
