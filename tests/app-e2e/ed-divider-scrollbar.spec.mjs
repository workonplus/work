// S87-04 ① 구분선(가로·세로 — 세로는 NOTE-칸세로선부터 좌우 칸)을 '/' 목록과 [넣기 ▾] 목록에서 넣고·지우고·저장 뒤 다시 열고·읽기 화면에서 같은 모양으로 그린다.
// ② 사진 묶음의 좌우·상하 스크롤 막대는 보이지 않되, 손가락 스크롤(CDP Input.dispatchTouchEvent)은 그대로 된다.
// 노트·일기·공유 페이지가 같은 공용 편집기·ed-render.mjs를 쓰므로 공용 편집기 시험 문서로 본다. 합성 데이터만.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {edPress} from './helpers/ed-tools.mjs';

const fixture = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const para = text => ({type: 'paragraph', attrs: {style: 'body'}, content: [{type: 'text', text}]});
const img = i => ({type: 'image', attrs: {src: `share:p${i}`, alt: '', width: 200}});
const doc = content => ({v: 'ed1', doc: {type: 'doc', content}});
const types = page => page.evaluate(() => window.ed.getValue().doc.content.map(n => n.type));
const list = page => page.locator('.ed-slash[aria-label="넣을 블록"]');
const compose = async (page, text) => (await page.context().newCDPSession(page)).send('Input.imeSetComposition', {text, selectionStart: text.length, selectionEnd: text.length});
async function open(page, d, query = '') {
  await page.goto(`${fixture}?photos=1&slash=1&blocks=off${query}${d ? `&doc=${encodeURIComponent(JSON.stringify(d))}` : ''}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
}
const body = page => page.getByRole('textbox', {name: '본문'});

for (const [label, viewport] of [['PC 1280', {width: 1280, height: 800}], ['폰 412', {width: 412, height: 900}]]) {
  test.describe(label, () => {
    test.use({viewport, hasTouch: label.startsWith('폰'), isMobile: label.startsWith('폰')});

    test("'/' 목록에 [구분선]·[세로 구분선]이 '넣기' 묶음으로 보이고, 한글을 치는 중에도 맞게 좁혀진다", async ({page}) => {
      await open(page);
      await body(page).click();
      await page.keyboard.type('/');
      await expect(list(page)).toBeVisible();
      await expect(list(page).getByRole('option', {name: /^구분선/})).toHaveCount(1);
      await expect(list(page).getByRole('option', {name: /^세로 구분선/})).toHaveCount(1);
      await compose(page, '세');
      await expect(list(page).getByRole('option')).toHaveText([/세로 구분선/]);
      await compose(page, '구분');
      await expect(list(page).getByRole('option')).toHaveText([/구분선/, /세로 구분선/]);
    });

    // NOTE-칸세로선(요청 3681): '/' 세로 구분선 = 좌우 칸 둘 + 가운데 선(columns). 예전 낱개 세로선(vertical_rule) 글은 그대로 보이고 지운다.
    test("'/' 로 세로 구분선(좌우 칸)·가로 구분선 넣기 → 저장 값 다시 열기 → 읽기 화면 같은 모양", async ({page}) => {
      await open(page);
      await body(page).click();
      await page.keyboard.type('위');
      await page.keyboard.press('Enter');
      await page.keyboard.type('/세로');
      await page.keyboard.press('Enter');
      await expect(page.locator('.ed-input .ed-cols .ed-col')).toHaveCount(2);
      await page.keyboard.type('왼');
      await page.locator('.ed-input .ed-cols .ed-col').nth(1).click();
      await page.keyboard.press('Control+End');
      await page.keyboard.type('/구분선');
      await page.keyboard.press('Enter');
      await expect(page.locator('.ed-input hr.ed-hr')).toHaveCount(1);
      expect(await types(page)).toContain('columns');
      // 저장 값 → 다시 열기
      const saved = await page.evaluate(() => window.ed.getValue());
      await open(page, saved);
      await expect(page.locator('.ed-input .ed-cols .ed-col')).toHaveCount(2);
      await expect(page.locator('.ed-input hr.ed-hr')).toHaveCount(1);
      // 읽기 화면(ed-render.mjs, 공유 페이지·노트 읽기가 같은 부품): 같은 칸·같은 선
      await page.evaluate(() => window.renderOut());
      const cols = page.locator('#out .ed-cols .ed-col');
      await expect(cols).toHaveCount(2);
      expect(parseFloat(await cols.nth(1).evaluate(el => getComputedStyle(el).borderLeftWidth))).toBeGreaterThan(0);
      await expect(page.locator('#out hr.ed-hr')).toHaveCount(1);
    });

    test('예전 낱개 세로선 글: 그대로 보이고(편집·읽기) 고른 뒤 Backspace로 지우고 ↶로 되돌린다', async ({page}) => {
      await open(page, doc([para('위'), {type: 'vertical_rule'}, para('아래')]));
      await expect(page.locator('.ed-input .ed-vr')).toHaveCount(1);
      await page.evaluate(() => window.renderOut());
      const vr = page.locator('#out .ed-vr');
      await expect(vr).toHaveCount(1);
      await expect(vr).toHaveAttribute('aria-orientation', 'vertical');
      const box = await vr.boundingBox();
      expect(box.height).toBeGreaterThan(20);
      expect(box.width).toBeLessThan(4);
      await page.locator('.ed-input .ed-vr').click();
      await page.keyboard.press('Backspace');
      await expect(page.locator('.ed-input .ed-vr')).toHaveCount(0);
      expect(await types(page)).not.toContain('vertical_rule');
      await page.keyboard.press('Control+z');
      await expect(page.locator('.ed-input .ed-vr')).toHaveCount(1);
    });

    test('[넣기 ▾] 목록(폰)·위 줄/⋯(PC)에서 [구분선]·[세로 구분선]을 눌러 넣는다', async ({page}) => {
      await open(page);
      await body(page).click();
      await page.keyboard.type('가나다');
      await edPress(page, '세로 구분선', {tap: label.startsWith('폰')});
      await expect(page.locator('.ed-input .ed-cols .ed-col')).toHaveCount(2); // NOTE-칸세로선: 좌우 칸
      await expect(page.locator('.ed-input .ed-vr')).toHaveCount(0);
      await body(page).click();
      await edPress(page, '구분선', {tap: label.startsWith('폰')});
      await expect(page.locator('.ed-input hr.ed-hr')).toHaveCount(1);
    });
  });
}

// 사진 줄 스크롤 막대: 스크롤은 되고(좌우로 밀림) 막대 두께는 0(칸 크기 = 보이는 크기).
const photos = n => Array.from({length: n}, (_, i) => img(i + 1));
const WIDE = doc([para('윗글'), {type: 'photo_row', content: photos(9)}, para('아랫글')]);
// 헤드리스 크롬은 막대를 원래 숨기므로 두께만으로는 부족하다: 막대를 끄는 스타일(scrollbar-width·::-webkit-scrollbar)이 실제로 걸렸는지 함께 본다.
const barThickness = loc => loc.evaluate(el => ({bar: el.offsetHeight - el.clientHeight, side: el.offsetWidth - el.clientWidth, scrollable: el.scrollWidth > el.clientWidth + 8,
  off: getComputedStyle(el).scrollbarWidth === 'none' && getComputedStyle(el, '::-webkit-scrollbar').display === 'none'}));

test.describe('폰 412 사진 줄 스크롤 막대', () => {
  test.use({viewport: {width: 412, height: 900}, hasTouch: true, isMobile: true});

  test('편집·읽기 모두 막대는 안 보이고 손가락으로는 좌우로 밀린다(10회)', async ({page}) => {
    for (let i = 0; i < 10; i++) {
      await open(page, WIDE);
      await expect(page.locator('.ed-input .ed-photo-row')).toHaveCount(1);
      const row = page.locator('.ed-input .ed-photo-row');
      await expect(row).toBeVisible();
      expect(await barThickness(row)).toEqual({bar: 0, side: 0, scrollable: true, off: true});
      const cdp = await page.context().newCDPSession(page);
      const b = await row.boundingBox();
      const y = b.y + b.height / 2, send = (type, p) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: p ? [{x: p, y, id: 1}] : []});
      const x0 = b.x + b.width - 30;
      await send('touchStart', x0);
      for (let s = 1; s <= 8; s++) await send('touchMove', x0 - s * 30);
      await send('touchEnd');
      await expect.poll(() => row.evaluate(el => el.scrollLeft)).toBeGreaterThan(20);
      // 읽기 화면(ed-render.mjs)도 같은 규칙
      await page.evaluate(() => window.renderOut());
      const read = page.locator('#out .ed-photo-row');
      expect(await barThickness(read)).toEqual({bar: 0, side: 0, scrollable: true, off: true});
    }
  });

  test('코드 칸 같은 다른 스크롤 영역은 그대로 막대 규칙을 받지 않는다', async ({page}) => {
    await open(page, doc([para('글')]));
    const css = await page.evaluate(() => [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } }).map(r => r.cssText).filter(t => /scrollbar/.test(t) && /ed-photo-row/.test(t)).join('\n'));
    expect(css).toMatch(/ed-photo-row[^{]*\{[^}]*scrollbar-width:\s*none/);
    expect(css).not.toMatch(/ed-code[^{]*\{[^}]*scrollbar-width/);
  });
});

test.describe('PC 1280 사진 줄 스크롤 막대', () => {
  test.use({viewport: {width: 1280, height: 800}});

  test('막대는 안 보이고 휠·키보드 스크롤은 그대로 된다(10회)', async ({page}) => {
    for (let i = 0; i < 10; i++) {
      await open(page, doc([para('윗글'), {type: 'photo_row', content: photos(14)}, para('아랫글')]));
      const row = page.locator('.ed-input .ed-photo-row');
      await expect(row).toBeVisible();
      expect(await barThickness(row)).toEqual({bar: 0, side: 0, scrollable: true, off: true});
      const b = await row.boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.wheel(300, 0);
      await expect.poll(() => row.evaluate(el => el.scrollLeft)).toBeGreaterThan(50);
    }
  });
});
