// ED-표크기끌기: 표 오른쪽 아래 손잡이를 위아래로 끌면 줄 높이가 바뀐다(좌우는 칸 폭 — ed-basics.spec.mjs). 시험용 편집기 화면만 쓴다.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';

const url = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const para = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const table = ({rows = 3, cols = 3, height = null, width = 150, text = (r, c) => `${r}${c}`} = {}) => ({type: 'table', content: Array.from({length: rows}, (_, r) => ({type: 'table_row',
  ...(height ? {attrs: {height: Array.isArray(height) ? height[r] : height}} : {}),
  content: Array.from({length: cols}, (_, c) => ({type: r ? 'table_cell' : 'table_header', attrs: width ? {colwidth: [width]} : {}, content: [para(text(r, c))]}))}))});
const ed1 = (...nodes) => ({v: 'ed1', doc: {type: 'doc', content: nodes}});
const open = async (page, doc) => {
  await page.goto(`${url}?doc=${encodeURIComponent(JSON.stringify(doc))}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  return page.getByRole('textbox', {name: '본문'});
};
const value = page => page.evaluate(() => window.ed.getValue());
const saved = async page => { const t = (await value(page)).doc.content.find(n => n.type === 'table'); return {heights: t.content.map(r => r.attrs?.height ?? 0), widths: t.content[0].content.map(c => c.attrs.colwidth?.[0] ?? 0)}; };
const shown = (page, root = '.ed-input') => page.locator(`${root} tr`).evaluateAll(l => l.map(e => e.getBoundingClientRect().height));
const sum = l => l.reduce((a, b) => a + b, 0);
const near = (a, b, tol = 1) => expect(Math.abs(a - b), `${a} ≈ ${b}`).toBeLessThanOrEqual(tol);
// Presses the handle and moves by (dx, dy); the button stays down (drop lets go).
const grab = async (page, dx, dy) => {
  await page.locator('.ed-input table').hover();
  const h = await laidOutBox(page.locator('.ed-table-resize')), x = h.x + h.width / 2, y = h.y + h.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, {steps: 6});
  await expect(page.locator('.ed-table-wrap')).toHaveClass(/is-resizing/);
};
const drop = page => page.mouse.up();

test.describe('표 줄 높이 끌기', () => {
  test.use({viewport: {width: 1280, height: 900}});

  test('아래로 끌면 모든 줄이 같은 비율로 커지고(폭은 그대로), 저장·읽기 화면·다시 열기가 같다, 되돌리기 한 번', async ({page}) => {
    await open(page, ed1(table({height: [40, 80, 60]}), para('뒤')));
    const before = await shown(page), was = await saved(page), changes = await page.evaluate(() => window.changes);
    await grab(page, 2, 90);
    const live = await shown(page);
    near(sum(live), sum(before) + 90, 2);
    expect(await page.evaluate(() => window.changes), '끄는 동안에는 저장하지 않는다').toBe(changes);
    await drop(page);
    const after = await shown(page), now = await saved(page);
    live.forEach((h, i) => near(after[i], h));
    after.forEach((h, i) => { near(h, before[i] * 1.5); near(now.heights[i], h); });
    expect(now.widths).toEqual(was.widths);
    // The reader, also at a phone's width.
    await page.evaluate(() => window.renderOut());
    await page.locator('#out').evaluate(el => { el.style.display = 'block'; });
    (await shown(page, '#out')).forEach((h, i) => near(h, after[i]));
    await page.setViewportSize({width: 390, height: 900});
    (await shown(page, '#out')).forEach((h, i) => near(h, after[i]));
    await page.setViewportSize({width: 1280, height: 900});
    const doc = await value(page);
    await page.locator('#out').evaluate(el => { el.style.display = ''; });
    await page.locator('.ed-input td').first().click();
    await page.keyboard.press('Control+z');
    expect(await saved(page)).toEqual(was);
    await open(page, doc);
    (await shown(page)).forEach((h, i) => near(h, after[i]));
  });

  test('좌우만 끌면 줄 높이는 저장하지 않고, 폭을 정한 적 없는 표를 위아래만 끌면 폭도 저장하지 않는다(손 떨림 5px)', async ({page}) => {
    await open(page, ed1(table(), para('뒤')));
    await grab(page, -90, 5); await drop(page);
    const side = await saved(page);
    expect(side.heights).toEqual([0, 0, 0]);
    near(sum(side.widths), 360, 3);
    await open(page, ed1(table({width: 0}), para('뒤')));
    const w = (await laidOutBox(page.locator('.ed-input table'))).width;
    await grab(page, 5, 60); await drop(page);
    const down = await saved(page);
    expect(down.widths).toEqual([0, 0, 0]);
    expect(down.heights.every(h => h > 50)).toBe(true);
    near((await laidOutBox(page.locator('.ed-input table'))).width, w);
  });

  test('대각선으로 끌면 폭과 높이가 함께 바뀌고, 되돌리기 한 번에 함께 돌아온다', async ({page}) => {
    await open(page, ed1(table(), para('뒤')));
    const was = await saved(page), h0 = sum(await shown(page));
    await grab(page, 150, 90); await drop(page);
    const now = await saved(page);
    near(sum(now.widths), 600, 3);
    near(sum(await shown(page)), h0 + 90, 3);
    await page.locator('.ed-input td').first().click();
    await page.keyboard.press('Control+z');
    expect(await saved(page)).toEqual(was);
  });

  test('위로 끝까지 끌어도 글이 잘리지 않는다: 글 높이에서 멈추고, 저장값이 없어져 예전 표와 같아진다', async ({page}) => {
    const long = (r, c) => r === 1 && c === 1 ? '여러 줄로 접히는 긴 글을 넣은 칸입니다 여러 줄로 접히는 긴 글' : `${r}${c}`;
    await open(page, ed1(table({text: long}), para('뒤')));
    const least = await shown(page);
    expect(least[1]).toBeGreaterThan(least[0] + 10);
    // Already as low as the letters: nothing to save.
    await grab(page, 0, -80); await drop(page);
    expect((await saved(page)).heights).toEqual([0, 0, 0]);
    await grab(page, 0, 200); await drop(page);
    expect((await saved(page)).heights.every(h => h > 0)).toBe(true);
    await grab(page, 0, -700);
    (await shown(page)).forEach((h, i) => near(h, least[i]));
    await drop(page);
    (await shown(page)).forEach((h, i) => near(h, least[i]));
    expect((await saved(page)).heights).toEqual([0, 0, 0]);
    // A narrower table folds the letters into more lines: the row grows past its saved height, nothing is cut.
    await grab(page, -250, 0); await drop(page);
    const cut = await page.locator('.ed-input td, .ed-input th').evaluateAll(l => l.some(e => e.scrollHeight > e.clientHeight + 1));
    expect(cut).toBe(false);
  });

  test('Esc는 취소: 높이도 폭도 끌기 전 그대로, 저장 없음', async ({page}) => {
    await open(page, ed1(table({width: 0}), para('뒤')));
    const before = await shown(page), was = JSON.stringify(await value(page)), box = await laidOutBox(page.locator('.ed-input table'));
    await grab(page, 120, 90);
    expect(sum(await shown(page))).toBeGreaterThan(sum(before) + 60);
    await page.keyboard.press('Escape');
    await expect(page.locator('.ed-table-wrap')).not.toHaveClass(/is-resizing/);
    await drop(page);
    expect(await shown(page)).toEqual(before);
    expect((await laidOutBox(page.locator('.ed-input table'))).width).toBe(box.width);
    expect(JSON.stringify(await value(page))).toBe(was);
  });

  test('줄 더하기·지우기·칸 합치기·나누기·복사 뒤에도 줄 높이가 남는다(새 줄은 기준 줄과 같은 높이)', async ({page}) => {
    const box = await open(page, ed1(table({height: [40, 80, 60]}), para('뒤')));
    const heights = async () => (await saved(page)).heights;
    const pick = async (at, name) => {
      const ctx = page.getByRole('menu', {name: '표 칸 메뉴'});
      await at.click({button: 'right'});
      await ctx.getByRole('menuitem', {name: '표 칸 메뉴 더 열기'}).click();
      await ctx.getByRole('menuitem', {name, exact: true}).click();
      if (name === '위에 행 넣기') await page.keyboard.press('Escape'); // that one keeps the bar open
      await expect(ctx).toBeHidden();
    };
    const cell = (r, c) => box.locator('tr').nth(r).locator('td,th').nth(c);
    await cell(2, 2).click();
    await page.keyboard.press('Tab'); // the last cell: a new row
    await expect.poll(heights).toEqual([40, 80, 60, 60]);
    await page.keyboard.press('Control+z');
    await expect.poll(heights).toEqual([40, 80, 60]);
    await pick(cell(1, 0), '위에 행 넣기');
    expect(await heights()).toEqual([40, 80, 80, 60]);
    await pick(cell(1, 0), '행 삭제');
    expect(await heights()).toEqual([40, 80, 60]);
    // Merge two cells of a row, then split them.
    const a = await laidOutBox(cell(1, 0)), b = await laidOutBox(cell(1, 1));
    await page.mouse.move(a.x + 40, a.y + 20); await page.mouse.down(); await page.mouse.move(b.x + 40, b.y + 20, {steps: 5}); await page.mouse.up();
    await pick(cell(1, 1), '칸 합치기');
    expect(await heights()).toEqual([40, 80, 60]);
    await pick(cell(1, 0), '칸 나누기');
    expect(await heights()).toEqual([40, 80, 60]);
    // The whole table copied and pasted below: the same heights. A table from elsewhere brings none.
    await box.locator('.ed-table-grip').click();
    await page.evaluate(() => {
      const t = new DataTransfer();
      document.querySelector('.ed-input').dispatchEvent(new ClipboardEvent('copy', {clipboardData: t, bubbles: true, cancelable: true}));
      window.copied = t.getData('text/html');
    });
    await page.keyboard.press('Control+End');
    await expect.poll(() => page.evaluate(() => { const st = window.ed.view.state; return st.selection.from === st.doc.content.size - 1; })).toBe(true);
    await page.evaluate(() => {
      const t = new DataTransfer(); t.setData('text/html', window.copied); t.setData('text/plain', '00');
      document.querySelector('.ed-input').dispatchEvent(new ClipboardEvent('paste', {clipboardData: t, bubbles: true, cancelable: true}));
    });
    await expect(box.locator('table')).toHaveCount(2);
    expect((await value(page)).doc.content.filter(n => n.type === 'table')[1].content.map(r => r.attrs?.height)).toEqual([40, 80, 60]);
  });

  test('이상한 높이 값은 버리고, 값이 없는 옛 표는 줄에 높이를 적지 않는다', async ({page}) => {
    await open(page, ed1(table({rows: 7, height: [-5, 0, 1.5, 99999, '80', null, 50]}), para('뒤')));
    expect((await saved(page)).heights).toEqual([0, 0, 0, 0, 0, 0, 50]);
    await page.evaluate(() => window.renderOut());
    for (const root of ['.ed-input', '#out']) expect(await page.locator(`${root} tr`).evaluateAll(l => l.map(e => e.style.height))).toEqual(['', '', '', '', '', '', '50px']);
  });

  test('끄는 동안·테두리 위의 표시 테두리가 네 면 모두 보인다(글 폭에 꽉 찬 표도)', async ({page}) => {
    for (const width of [150, 1000]) {
      await open(page, ed1(para('앞'), table({width}), para('뒤')));
      const wrap = page.locator('.ed-table-wrap');
      // The picture just inside each side of the table must be the outline's colour.
      const sides = async () => {
        const at = await wrap.evaluate(el => {
          const t = el.querySelector('table'), r = t.getBoundingClientRect(), c = getComputedStyle(t, '::after');
          return {x: r.left, y: r.top, w: r.width, h: r.height, color: c.borderTopColor, widths: [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth]};
        });
        expect(at.widths).toEqual(['2px', '2px', '2px', '2px']);
        const png = (await page.screenshot({clip: {x: Math.floor(at.x) - 4, y: Math.floor(at.y) - 4, width: Math.ceil(at.w) + 8, height: Math.ceil(at.h) + 8}})).toString('base64');
        return page.evaluate(async ({png, color}) => {
          const img = new Image(); img.src = `data:image/png;base64,${png}`; await img.decode();
          const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
          const g = cv.getContext('2d', {willReadFrequently: true}); g.drawImage(img, 0, 0);
          const want = color.match(/\d+/g).slice(0, 3).map(Number), W = img.width, H = img.height;
          const hit = (x, y) => [...g.getImageData(x, y, 1, 1).data].slice(0, 3).every((v, i) => Math.abs(v - want[i]) <= 3);
          // Along a short way across each side, at a third of its length (off the handle).
          const across = f => Array.from({length: 9}, (_, i) => f(i)).some(([x, y]) => hit(x, y));
          const px = Math.round(W / 3) + 7, py = Math.round(H / 3) + 5;
          return {top: across(i => [px, i]), bottom: across(i => [px, H - 1 - i]), left: across(i => [i, py]), right: across(i => [W - 1 - i, py])};
        }, {png, color: at.color});
      };
      const all = {top: true, bottom: true, left: true, right: true};
      const r = await laidOutBox(wrap.locator('table'));
      await page.mouse.move(r.x + 1, r.y + r.height / 2);
      await expect(wrap).toHaveClass(/is-edge/);
      expect(await sides(), `테두리 위(${width})`).toEqual(all);
      await grab(page, 0, 40);
      expect(await sides(), `끄는 동안(${width})`).toEqual(all);
      await drop(page);
    }
  });
});

test('손가락 화면(폰)에는 크기 손잡이가 없다', async ({browser}) => {
  const page = await browser.newPage({viewport: {width: 390, height: 800}, hasTouch: true, isMobile: true});
  await open(page, ed1(table({cols: 2, height: 60}), para('뒤')));
  await expect(page.locator('.ed-table-resize')).toBeHidden();
  expect((await shown(page)).every(h => Math.abs(h - 60) < 1)).toBe(true);
  await page.close();
});

// 같은 편집기를 쓰는 화면: 큰 창(노트·업데이트·기록의 [크게])에서도 같은 끌기가 되고, 끄는 중 Esc는 끌기만 취소한다(창은 그대로).
test('큰 창에서도 줄 높이가 바뀌어 저장으로 넘어가고, 끄는 중 Esc가 창을 닫지 않는다', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 800});
  await openHome(page);
  await page.evaluate(async doc => {
    const m = await import('/app/ed-window.js');
    window.__saves = [];
    window.__edw = m.openEdWindow({title: '시험 쓰기', doc, text: '', save: {run: async r => { window.__saves.push(r); return {ok: true}; }}});
    await window.__edw.ready;
  }, ed1(table(), para('뒤')));
  const win = page.locator('#edWindow');
  const drag = async dy => {
    await win.locator('.ed-input table').hover();
    const h = await laidOutBox(win.locator('.ed-table-resize')), x = h.x + h.width / 2, y = h.y + h.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y + dy, {steps: 5});
    await expect(win.locator('.ed-table-wrap')).toHaveClass(/is-resizing/);
  };
  await drag(90);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(win).toBeVisible();
  await expect(win.locator('.ed-table-wrap')).not.toHaveClass(/is-resizing/);
  expect(await win.locator('.ed-input tr').evaluateAll(l => l.map(e => e.style.height))).toEqual(['', '', '']);
  await drag(90); await page.mouse.up();
  await win.getByRole('button', {name: '저장', exact: true}).click();
  await expect.poll(() => page.evaluate(() => window.__saves.length)).toBe(1);
  const rows = await page.evaluate(() => window.__saves[0].value.doc.content[0].content.map(r => r.attrs?.height ?? 0));
  expect(rows.every(h => h > 50)).toBe(true);
});
