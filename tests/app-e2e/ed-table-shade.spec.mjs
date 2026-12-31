// 표 칸 음영(요청 5535번): 표 단추 줄 [음영 ▾]·칸 메뉴 [음영]에서 고른 칸의 바탕색을 넣고 뺀다. 시험용 편집기 화면만 쓴다.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';
import {noteViewOpen} from './helpers/note-view.mjs';

const url = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const para = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const table = (shade = () => null, rows = 3, cols = 3) => ({type: 'table', content: Array.from({length: rows}, (_, r) => ({type: 'table_row',
  content: Array.from({length: cols}, (_, c) => ({type: r ? 'table_cell' : 'table_header', attrs: shade(r, c) ? {shade: shade(r, c)} : {}, content: [para(`${r}${c}`)]}))}))});
const ed1 = (...nodes) => ({v: 'ed1', doc: {type: 'doc', content: nodes}});
const open = async (page, doc) => {
  await page.goto(`${url}?doc=${encodeURIComponent(JSON.stringify(doc))}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  return page.getByRole('textbox', {name: '본문'});
};
const value = page => page.evaluate(() => window.ed.getValue());
const shades = async (page, i = 0) => (await value(page)).doc.content.filter(n => n.type === 'table')[i].content.map(r => r.content.map(c => c.attrs.shade ?? '').join(','));
const cell = (page, r, c, root = '.ed-input') => page.locator(`${root} tr`).nth(r).locator('td,th').nth(c);
const bg = loc => loc.evaluate(e => getComputedStyle(e).backgroundColor);
const panel = page => page.getByRole('group', {name: '칸 음영', exact: true});
const pick = async (page, name) => { await page.locator('.ed-table-tools').getByRole('button', {name: '칸 음영 선택'}).click(); await panel(page).getByRole('button', {name, exact: true}).click(); await expect(panel(page)).toBeHidden(); };
const dragCells = async (page, a, b) => {
  const p = await laidOutBox(cell(page, ...a)), q = await laidOutBox(cell(page, ...b));
  await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2); await page.mouse.down();
  await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2, {steps: 5}); await page.mouse.up();
};

test.describe('PC 1280', () => {
  test.use({viewport: {width: 1280, height: 900}});

  test('한 칸·끌어 고른 칸·표 전체에 넣고 [음영 없음]으로 지운다, 되돌리기 한 번', async ({page}) => {
    await open(page, ed1(table(), para('뒤')));
    await cell(page, 1, 1).click();
    await pick(page, '음영 노랑');
    expect(await shades(page)).toEqual([',,', ',yellow,', ',,']);
    // The list shows what the cell has now.
    await page.locator('.ed-table-tools').getByRole('button', {name: '칸 음영 선택'}).click();
    await expect(panel(page).getByRole('button', {name: '음영 노랑'})).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await dragCells(page, [1, 0], [2, 1]);
    await pick(page, '음영 가장 진한 회색');
    expect(await shades(page)).toEqual([',,', 'gray5,gray5,', 'gray5,gray5,']);
    expect(await cell(page, 1, 0).evaluate(e => getComputedStyle(e).color)).toBe('rgb(255, 255, 255)');
    await page.keyboard.press('Control+z');
    expect(await shades(page)).toEqual([',,', ',yellow,', ',,']);
    await page.locator('.ed-table-grip').click();
    await pick(page, '음영 하늘');
    expect(await shades(page)).toEqual(Array(3).fill('sky,sky,sky'));
    await pick(page, '음영 없음');
    expect(await shades(page)).toEqual(Array(3).fill(',,'));
  });

  test('칸 메뉴(우클릭): 끌어 고른 칸 어디를 눌러도 고른 것이 남고, 고른 칸 모두에 들어간다', async ({page}) => {
    await open(page, ed1(para('앞'), table(), para('뒤')));
    await dragCells(page, [0, 0], [1, 1]);
    await cell(page, 0, 0).click({button: 'right'});
    await expect(page.locator('.ed-input .selectedCell')).toHaveCount(4);
    const ctx = page.getByRole('menu', {name: '표 칸 메뉴'});
    await ctx.getByRole('menuitem', {name: '표 칸 메뉴 더 열기'}).click();
    await ctx.getByRole('menuitem', {name: '칸 음영 선택'}).click();
    await expect(ctx).toBeHidden();
    // The box opens right at the cells, not at the button row.
    const box = await laidOutBox(panel(page)), at = await laidOutBox(cell(page, 0, 0));
    expect(Math.abs(box.y - (at.y + at.height))).toBeLessThan(12);
    await panel(page).getByRole('button', {name: '음영 분홍'}).click();
    expect(await shades(page)).toEqual(['pink,pink,', 'pink,pink,', ',,']);
  });

  test('저장 뒤 다시 열기·읽기 화면이 같은 색이고, 어두운 화면에서는 짝 색으로 보인다', async ({page}) => {
    const names = [['yellow', 'gray1', 'gray5'], ['mint', '', 'purple']], doc = ed1(table((r, c) => names[r][c], 2, 3), para('뒤'));
    for (const colorScheme of ['light', 'dark']) {
      await page.emulateMedia({colorScheme});
      await open(page, doc);
      expect(await value(page).then(v => v.doc.content[0].content.map(r => r.content.map(c => c.attrs.shade ?? '')))).toEqual(names);
      await page.evaluate(() => window.renderOut());
      await page.locator('#out').evaluate(el => { el.style.display = 'block'; });
      const seen = new Set();
      for (const [r, c] of [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2]]) {
        const a = await bg(cell(page, r, c));
        expect(await bg(cell(page, r, c, '#out'))).toBe(a);
        seen.add(a);
      }
      expect(seen.size).toBe(6);
    }
    // Printing keeps the colours (white letters never stand on bare paper).
    expect(await cell(page, 0, 2).evaluate(e => getComputedStyle(e).printColorAdjust || getComputedStyle(e).webkitPrintColorAdjust)).toBe('exact');
  });

  test('더한 줄·열은 음영 없음, 나눈 칸은 모두 같은 음영, 합친 칸은 첫 칸의 음영', async ({page}) => {
    await open(page, ed1(table((r, c) => r === 1 ? ['blue', 'green', 'gray3'][c] : null), para('뒤')));
    const tools = page.locator('.ed-table-tools');
    await cell(page, 1, 0).click();
    await tools.getByRole('button', {name: '아래에 행 넣기'}).click();
    await tools.getByRole('button', {name: '오른쪽에 열 넣기'}).click();
    expect(await shades(page)).toEqual([',,,', 'blue,,green,gray3', ',,,', ',,,']);
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z');
    await dragCells(page, [1, 0], [1, 1]);
    await tools.getByRole('button', {name: '칸 합치기'}).click();
    expect(await shades(page)).toEqual([',,', 'blue,gray3', ',,']);
    await tools.getByRole('button', {name: '칸 나누기'}).click();
    expect(await shades(page)).toEqual([',,', 'blue,blue,gray3', ',,']);
  });

  test('고른 칸은 어느 음영 위에서도 색을 가리지 않고 테두리로 보인다', async ({page}) => {
    await open(page, ed1(table(() => 'gray5'), para('뒤')));
    const plain = await bg(cell(page, 1, 1));
    await dragCells(page, [1, 0], [1, 1]);
    await expect(page.locator('.ed-input .selectedCell')).toHaveCount(2);
    expect(await bg(cell(page, 1, 1))).toBe(plain);
    const line = loc => loc.evaluate(e => { const s = getComputedStyle(e, '::after'); return s.content === 'none' ? '' : s.borderTopWidth; });
    expect(await line(cell(page, 1, 1))).toBe('2px');
    expect(await line(cell(page, 2, 1))).toBe('');
  });

  test('복사본에는 실제 색이 실리고 우리 표로 다시 붙이면 같은 이름, 엑셀 표의 칸 색은 가까운 이름, 웹 표의 바탕색은 받지 않는다', async ({page}) => {
    await open(page, ed1(table((r, c) => r === c ? 'mint' : null), para('뒤')));
    const paste = html => page.evaluate(h => { const t = new DataTransfer(); t.setData('text/html', h); t.setData('text/plain', '표'); document.querySelector('.ed-input').dispatchEvent(new ClipboardEvent('paste', {clipboardData: t, bubbles: true, cancelable: true})); }, html);
    const toEnd = async () => { await page.keyboard.press('Control+End'); await expect.poll(() => page.evaluate(() => { const st = window.ed.view.state; return st.selection.from === st.doc.content.size - 1; })).toBe(true); };
    await page.locator('.ed-table-grip').click();
    const html = await page.evaluate(() => { const t = new DataTransfer(); document.querySelector('.ed-input').dispatchEvent(new ClipboardEvent('copy', {clipboardData: t, bubbles: true, cancelable: true})); return t.getData('text/html'); });
    expect(html).toMatch(/background-color:\s*(#d6f0e5|rgb\(214, 240, 229\))/);
    await toEnd(); await paste(html);
    await expect(page.locator('.ed-input table')).toHaveCount(2);
    expect(await shades(page, 1)).toEqual(['mint,,', ',mint,', ',,mint']);
    await toEnd();
    await paste('<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><style><!--td{padding:0}.xl65{background:#FFF2CC;mso-pattern:black none;}.xl66{background:white;}--></style></head><body><table><tr><td class="xl65">가</td><td class="xl66">나</td><td style="background:#D9D9D9">다</td></tr></table></body></html>');
    await expect(page.locator('.ed-input table')).toHaveCount(3);
    expect(await shades(page, 2)).toEqual(['yellow,,gray2']);
    await toEnd();
    await paste('<table><tr><td style="background-color: rgb(33, 33, 33)">가</td><td>나</td></tr></table>');
    await expect(page.locator('.ed-input table')).toHaveCount(4);
    expect(await shades(page, 3)).toEqual([',']);
  });
});

test('폰 360: 칸을 꾹 눌러 나온 메뉴에서 음영을 고르고, 상자가 화면 안에 다 들어온다', async ({browser}) => {
  const context = await browser.newContext({viewport: {width: 360, height: 800}, hasTouch: true, isMobile: true}), page = await context.newPage();
  await open(page, ed1(table(() => null, 3, 2), para('뒤')));
  await cell(page, 1, 1).tap();
  await cell(page, 1, 1).dispatchEvent('contextmenu', {bubbles: true, cancelable: true, pointerType: 'touch'});
  const ctx = page.getByRole('menu', {name: '표 칸 메뉴'});
  await ctx.getByRole('menuitem', {name: '표 칸 메뉴 더 열기'}).tap();
  await ctx.getByRole('menuitem', {name: '칸 음영 선택'}).tap();
  const box = await laidOutBox(panel(page));
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(await panel(page).evaluate(e => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await panel(page).getByRole('button', {name: '음영 살구'}).tap();
  expect(await shades(page)).toEqual([',', ',apricot', ',']);
  await context.close();
});

test.describe('좁은 창 500', () => {
  test.use({viewport: {width: 500, height: 800}});
  test('[음영]이 줄 끝 [⋯]에 들어가도 고를 수 있고, 칸 메뉴에서 열면 [⋯] 목록은 뜨지 않는다', async ({page}) => {
    await open(page, ed1(para('앞'), table(), para('뒤')));
    await cell(page, 1, 1).click();
    const more = page.getByRole('button', {name: '표 단추 더 보기', exact: true}), list = page.getByRole('group', {name: '표 단추 더 보기', exact: true});
    await more.click();
    const shade = list.getByRole('button', {name: '칸 음영 선택'});
    await shade.click();
    await expect(panel(page)).toBeVisible(); await expect(list).toBeVisible();
    await shade.click();
    await expect(panel(page)).toBeHidden(); await expect(list).toBeVisible();
    await shade.click();
    await panel(page).getByRole('button', {name: '음영 민트'}).click();
    expect(await shades(page)).toEqual([',,', ',mint,', ',,']);
    await expect(panel(page)).toBeHidden(); await expect(list).toBeHidden();
    await cell(page, 2, 2).click({button: 'right'});
    const ctx = page.getByRole('menu', {name: '표 칸 메뉴'});
    await ctx.getByRole('menuitem', {name: '표 칸 메뉴 더 열기'}).click();
    await ctx.getByRole('menuitem', {name: '칸 음영 선택'}).click();
    await expect(panel(page)).toBeVisible(); await expect(list).toBeHidden();
    await panel(page).getByRole('button', {name: '음영 분홍'}).click();
    expect(await shades(page)).toEqual([',,', ',mint,', ',,pink']);
  });
});

// 시험용 편집기 화면에는 앱의 화면별 링크 규칙(ui-standard.css #basketView a)이 없다 → 진짜 노트 읽기 화면에서 음영 칸의 링크가 읽히는지 본다.
for (const colorScheme of ['light', 'dark']) test(`노트 읽기 화면: 음영 칸의 링크가 바탕과 4.5:1 이상으로 읽힌다 (${colorScheme})`, async ({page}) => {
  const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', names = ['yellow', 'gray3', 'gray4', 'gray5'];
  const link = {type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text: '가상 링크', marks: [{type: 'link', attrs: {href: 'https://ok.example/'}}]}]};
  const note = {id: 'b0000000-0000-4000-8000-000000000001', workspace_id: 'w', kind: 'note', title: '음영 노트', raw_text: '가상 링크', attachments: [], tags: [], metadata: {}, archived_at: null, ai_export_allowed: true,
    occurred_at: '2026-10-05T01:00:00Z', created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z',
    doc: ed1({type: 'table', content: [{type: 'table_row', content: names.map(shade => ({type: 'table_cell', attrs: {shade}, content: [link]}))}]})};
  await page.setViewportSize({width: 1280, height: 860}); await page.emulateMedia({colorScheme});
  const get = (path, answer) => page.route(u => u.origin === SB && u.pathname === path, r => r.fulfill({json: answer(new URL(r.request().url()).searchParams)}));
  await openHome(page, {beforeLoad: async () => {
    for (const t of ['app_note_folders', 'app_record_links', 'app_note_comments', 'app_journal_memorable', 'app_todo_candidates']) await get('/rest/v1/' + t, () => []);
    await get('/rest/v1/app_notes', q => [note].filter(n => (!q.get('kind') || q.get('kind') === 'eq.note') && !q.get('metadata->>family_list') && !q.get('metadata->>work_list') && !q.get('journal_day')));
  }});
  await chooseBasketKind(page, 'note'); await noteViewOpen(page, 'list');
  await page.locator('#noteRows [data-note-row]').first().click();
  const links = page.locator('#basketView .ed-doc td a:visible');
  await expect(links).toHaveCount(names.length);
  const ratios = await links.evaluateAll(list => list.map(a => {
    const ctx = Object.assign(document.createElement('canvas'), {width: 1, height: 1}).getContext('2d', {willReadFrequently: true});
    const lum = c => { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const [x, y] = [lum(getComputedStyle(a).color), lum(getComputedStyle(a.closest('td')).backgroundColor)];
    return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
  }));
  for (const [i, r] of ratios.entries()) expect(r, names[i]).toBeGreaterThanOrEqual(4.5);
});
