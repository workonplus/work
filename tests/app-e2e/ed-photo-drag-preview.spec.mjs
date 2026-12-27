// S87-02 ② 가: 사진을 끌 때 (1) 끄는 사진 네모가 살짝 흐려진 채 손가락·마우스를 가로세로로 따라오고(ghost),
// (2) 다른 사진 옆에 붙을 자리에는 '붙은 모양' 미리보기가 뜨며, 끝나면(놓기·Esc) 둘 다 사라진다. 옛 '폰 줄 사이 끼우기'는 없다.
// 같은 편집 도구가 노트와 일기에 쓰이므로 두 화면 모두 같은 도구(공용 편집기 시험 문서)로 본다. 합성 데이터만.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';

const fixture = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const img = i => ({type: 'image', attrs: {src: `share:p${i}`, alt: '', width: 200}});
const para = text => ({type: 'paragraph', attrs: {style: 'body'}, content: [{type: 'text', text}]});
const DOC = {v: 'ed1', doc: {type: 'doc', content: [para('윗글'), img(1), img(2), img(3), para('아랫글')]}};
const kinds = page => page.evaluate(() => window.ed.getValue().doc.content.map(n => (n.type === 'image' ? 'p' + n.attrs.src.slice(-1) : n.type === 'photo_row' ? '[' + n.content.map(c => 'p' + c.attrs.src.slice(-1)).join(',') + ']' : n.content?.[0]?.text)));
async function open(page) {
  await page.goto(`${fixture}?photos=1&blocks=off&doc=${encodeURIComponent(JSON.stringify(DOC))}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('.ed-input .ed-photo-img').first()).toBeVisible();
}
const photo = (page, n) => page.locator('.ed-input .ed-photo').nth(n);

test.describe('PC 1280 사진 끌기 미리보기', () => {
  test.use({viewport: {width: 1280, height: 800}});

  test('끄는 사진은 흐려진 채 가로세로로 따라오고, 옆에 붙을 자리에 붙은 모양 미리보기가 뜬다', async ({page}) => {
    await open(page);
    await photo(page, 0).click();
    const g = await page.locator('.ed-grip').boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    const t = await photo(page, 1).boundingBox();
    await page.mouse.move(t.x + t.width - 8, t.y + t.height / 2, {steps: 10});
    const ghost = page.locator('.ed-drag-ghost-photo');
    await expect(ghost).toBeVisible();
    expect(+(await ghost.evaluate(el => getComputedStyle(el).opacity))).toBeLessThan(1);
    const gb = await ghost.boundingBox();
    expect(gb.x).toBeGreaterThan(t.x + t.width / 2 - gb.width); // 가로로도 따라온다(제자리 가로가 아니다)
    const pv = page.locator('.ed-join-preview');
    await expect(pv).toBeVisible();
    await expect(pv).toHaveAttribute('data-ed-side', '1');
    const pb = await pv.boundingBox();
    expect(pb.x + pb.width).toBeGreaterThan(t.x + t.width - 2);
    expect(pb.height).toBeGreaterThan(t.height - 4);
    // 가운데(위아래 줄 자리)로 옮기면 미리보기는 사라지고 가로선만 남는다(윗·아랫 가장자리는 위아래 붙임 자리다: ed-photo-stack.spec.mjs)
    await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, {steps: 6});
    await expect(pv).toBeHidden();
    await page.mouse.move(t.x + t.width - 8, t.y + t.height / 2, {steps: 6});
    await expect(pv).toBeVisible();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(pv).toBeHidden();
    await expect(ghost).toHaveCount(0);
    await expect.poll(() => kinds(page)).toEqual(['윗글', 'p1', 'p2', 'p3', '아랫글']);
  });

  test('놓으면 미리보기와 ghost가 사라지고 나란히 붙는다', async ({page}) => {
    await open(page);
    await photo(page, 0).click();
    const g = await page.locator('.ed-grip').boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    const t = await photo(page, 1).boundingBox();
    await page.mouse.move(t.x + t.width - 8, t.y + t.height / 2, {steps: 10});
    await expect(page.locator('.ed-join-preview')).toBeVisible();
    await page.mouse.up();
    await expect(page.locator('.ed-join-preview')).toBeHidden();
    await expect(page.locator('.ed-drag-ghost')).toHaveCount(0);
    await expect.poll(() => kinds(page)).toEqual(['윗글', '[p2,p1]', 'p3', '아랫글']);
  });
});

test.describe('폰 412 꾹 눌러 끌기 미리보기', () => {
  test.use({viewport: {width: 412, height: 800}, hasTouch: true, isMobile: true});

  test('꾹 눌러 끌면 흐린 사진이 따라오고 옆 자리에 미리보기, 놓으면 붙고 사라진다', async ({page}) => {
    await open(page);
    const a0 = await photo(page, 0).boundingBox(), t = await photo(page, 1).boundingBox();
    const a = {x: a0.x + a0.width / 2, y: a0.y + a0.height / 2}, e = {x: t.x + t.width - 8, y: t.y + t.height / 2};
    const seen = await page.evaluate(async ([a, e]) => {
      const target = document.elementFromPoint(a.x, a.y);
      const ev = (type, x, y, el) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1}));
      ev('pointerdown', a.x, a.y, target);
      await new Promise(r => setTimeout(r, 650));
      for (let i = 1; i <= 8; i++) { const x = a.x + (e.x - a.x) * i / 8, y = a.y + (e.y - a.y) * i / 8; ev('pointermove', x, y, document.elementFromPoint(x, y) || target); await new Promise(r => setTimeout(r, 16)); }
      const gh = document.querySelector('.ed-drag-ghost-photo'), pv = document.querySelector('.ed-join-preview');
      const out = {ghost: !!gh, opacity: gh ? +getComputedStyle(gh).opacity : 1, preview: !!pv && !pv.hidden};
      ev('pointerup', e.x, e.y, document.elementFromPoint(e.x, e.y) || target);
      return out;
    }, [a, e]);
    expect(seen.ghost).toBe(true);
    expect(seen.opacity).toBeLessThan(1);
    expect(seen.preview).toBe(true);
    await expect.poll(() => kinds(page)).toEqual(['윗글', '[p2,p1]', 'p3', '아랫글']);
    await expect(page.locator('.ed-join-preview')).toBeHidden();
    await expect(page.locator('.ed-drag-ghost')).toHaveCount(0);
  });
});
