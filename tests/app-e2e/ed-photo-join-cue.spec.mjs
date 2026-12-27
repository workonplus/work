// [V88-J1] #3699·#3701: 사진을 끌어 옆 사진에 붙일 때 (1) 끄는 동안 '붙을 자리'가 바로 보이고(세로 막대·위아래는 가로 막대, 놓은 결과와 같은 자리),
// (2) 붙이는 순간 붙인 사진이 붙을 대상 사진 크기로 한 번에 맞춰진다(↶ 한 번에 붙이기와 함께 취소). 사진을 직접 끄는 길(브라우저 끌기)과
// 손잡이·꾹 눌러 끄는 길이 같은 표시 부품·같은 계산을 쓴다. 같은 편집 도구가 노트·일기에 쓰여 공용 시험 문서로 본다. 합성 데이터만.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';

const fixture = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const img = (i, width) => ({type: 'image', attrs: {src: `share:p${i}`, alt: '', ...(width ? {width} : {})}});
const para = text => ({type: 'paragraph', attrs: {style: 'body'}, content: [{type: 'text', text}]});
const doc = (...nodes) => ({v: 'ed1', doc: {type: 'doc', content: nodes}});
const shape = page => page.evaluate(() => window.ed.getValue().doc.content.map(n => (n.type === 'image' ? 'p' + n.attrs.src.slice(-1) : n.type === 'photo_row' ? '[' + n.content.map(c => 'p' + c.attrs.src.slice(-1)).join(',') + ']' : n.content?.[0]?.text)));
const widths = page => page.evaluate(() => { const out = {}; const walk = n => { if (n.type === 'image') out['p' + n.attrs.src.slice(-1)] = n.attrs.width || 0; (n.content || []).forEach(walk); }; window.ed.getValue().doc.content.forEach(walk); return out; });
const photo = (page, n) => page.locator('.ed-input .ed-photo').nth(n);
async function open(page, d) {
  await page.goto(`${fixture}?photos=1&blocks=off&doc=${encodeURIComponent(JSON.stringify(d))}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('.ed-input .ed-photo').first()).toBeVisible();
}
const boxes = page => page.evaluate(() => [...document.querySelectorAll('.ed-input .ed-photo')].map(f => { const r = f.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height)}; }));

test.describe('PC 1280 사진을 직접 끌어 붙이기', () => {
  test.use({viewport: {width: 1280, height: 900}});
  const DOC = doc(para('윗글'), img(1, 200), img(2, 120), img(3, 200), para('아랫글'));

  // 사진 n을 마우스로 잡고(브라우저 끌기) 사진 m의 가장자리(fx 비율)까지 끈다. 놓지 않는다.
  async function dragTo(page, n, m, fx, fy = 0.5) {
    const a = await photo(page, n).boundingBox();
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    const t = await photo(page, m).boundingBox();
    await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2 + 6, {steps: 3});
    await page.mouse.move(t.x + t.width * fx, t.y + t.height * fy, {steps: 12});
    return t;
  }

  test('끄는 동안 옆 사진 가장자리에 세로 막대와 붙을 모양이 뜨고, 놓으면 사라지며 결과 자리와 같다', async ({page}) => {
    await open(page, DOC);
    const t = await dragTo(page, 0, 1, 0.97);
    const line = page.locator('.ed-drop-line.ed-drop-line-v'), pv = page.locator('.ed-join-preview');
    await expect(line).toBeVisible();
    await expect(pv).toBeVisible();
    await expect(pv).toHaveAttribute('data-ed-side', '1');
    const lb = await line.boundingBox();
    expect(Math.abs(lb.x - (t.x + t.width))).toBeLessThan(8); // 붙을 사진의 오른쪽 가장자리
    expect(lb.height).toBeGreaterThan(t.height - 4);
    await page.mouse.up();
    await expect(line).toBeHidden();
    await expect(pv).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p2,p1]', 'p3', '아랫글']); // 표시한 오른쪽 = 결과 p2 오른쪽에 p1
  });

  test('왼쪽 가장자리면 막대도 왼쪽, 가운데면 막대 없이 줄 사이(가로선)만 보인다', async ({page}) => {
    await open(page, DOC);
    const t = await dragTo(page, 2, 1, 0.03);
    const line = page.locator('.ed-drop-line.ed-drop-line-v');
    await expect(line).toBeVisible();
    await expect(page.locator('.ed-join-preview')).toHaveAttribute('data-ed-side', '-1');
    expect(Math.abs((await line.boundingBox()).x - t.x)).toBeLessThan(8);
    await page.mouse.move(t.x + t.width / 2, t.y + t.height * 0.5, {steps: 6});
    await expect(line).toBeHidden();
    await expect(page.locator('.ed-drop-line')).toBeVisible(); // 줄 사이 가로선
    await page.mouse.up();
    await expect(page.locator('.ed-drop-line')).toBeHidden();
  });

  test('끄는 중 Esc = 표시가 사라지고 아무것도 바뀌지 않는다(D4)', async ({page}) => {
    await open(page, DOC);
    await dragTo(page, 0, 1, 0.97);
    await expect(page.locator('.ed-drop-line.ed-drop-line-v')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(page.locator('.ed-drop-line')).toBeHidden();
    await expect(page.locator('.ed-join-preview')).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(['윗글', 'p1', 'p2', 'p3', '아랫글']);
  });

  test('위아래 가장자리면 가로 막대가 붙을 사진 위·아래에 뜬다(위아래 붙임)', async ({page}) => {
    await open(page, DOC);
    const t = await dragTo(page, 0, 1, 0.5, 0.97);
    const line = page.locator('.ed-drop-line');
    await expect(line).toBeVisible();
    await expect(line).not.toHaveClass(/ed-drop-line-v/);
    const lb = await line.boundingBox();
    expect(Math.abs(lb.y - (t.y + t.height))).toBeLessThan(8);
    await page.mouse.up();
    await expect(line).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p2,p1]', 'p3', '아랫글']);
  });

  test('붙인 직후 두 사진 크기가 붙을 대상에 맞춰져 있다(두 번째 손짓 없음), ↶ 한 번에 함께 취소', async ({page}) => {
    await open(page, DOC);
    await dragTo(page, 0, 1, 0.97); // p1(폭 200)을 p2(폭 120) 오른쪽에 붙인다
    await page.mouse.up();
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p2,p1]', 'p3', '아랫글']);
    expect(await widths(page)).toEqual({p2: 120, p1: 120, p3: 200});
    const b = await boxes(page);
    expect(Math.abs(b[0].h - b[1].h)).toBeLessThanOrEqual(1);
    expect(Math.abs(b[0].w - b[1].w)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Control+z'); // 한 번에 붙이기와 크기 맞춤이 함께 돌아간다
    await expect.poll(() => shape(page)).toEqual(['윗글', 'p1', 'p2', 'p3', '아랫글']);
    expect(await widths(page)).toEqual({p1: 200, p2: 120, p3: 200});
  });

  test('이미 묶음인 줄에 세 번째를 붙여도 같은 규칙(붙인 사진만 대상 크기)', async ({page}) => {
    await open(page, doc(para('윗글'), {type: 'photo_row', content: [img(1, 150), img(2, 150)]}, img(3, 300), para('아랫글')));
    await dragTo(page, 2, 1, 0.97);
    await page.mouse.up();
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p1,p2,p3]', '아랫글']);
    expect(await widths(page)).toEqual({p1: 150, p2: 150, p3: 150});
    const b = await boxes(page);
    expect(new Set(b.map(x => x.h)).size).toBe(1);
  });

  test('폭이 없던 사진을 대상으로 붙여도 두 사진 높이가 같다', async ({page}) => {
    await open(page, doc(para('윗글'), img(1), img(2, 180), para('아랫글')));
    await dragTo(page, 1, 0, 0.97);
    await page.mouse.up();
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p1,p2]', '아랫글']);
    const b = await boxes(page);
    expect(Math.abs(b[0].h - b[1].h)).toBeLessThanOrEqual(1);
  });
});

test.describe('손잡이로 끌어 붙이기(PC 1280)도 같은 크기 맞춤', () => {
  test.use({viewport: {width: 1280, height: 900}});
  test('손잡이로 끌어 붙이면 붙인 직후 두 사진 높이가 같다', async ({page}) => {
    await open(page, doc(para('윗글'), img(1, 200), img(2, 120), para('아랫글')));
    await photo(page, 0).click();
    const g = await page.locator('.ed-grip').boundingBox();
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    const t = await photo(page, 1).boundingBox();
    await page.mouse.move(t.x + t.width - 8, t.y + t.height / 2, {steps: 10});
    await expect(page.locator('.ed-drop-line.ed-drop-line-v')).toBeVisible();
    await page.mouse.up();
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p2,p1]', '아랫글']);
    expect(await widths(page)).toEqual({p2: 120, p1: 120});
    const b = await boxes(page);
    expect(Math.abs(b[0].h - b[1].h)).toBeLessThanOrEqual(1);
  });
});

test.describe('[옆 사진과 나란히] 단추도 같은 크기 맞춤(PC 1280)', () => {
  test.use({viewport: {width: 1280, height: 900}});
  test('고른 사진을 위 사진과 나란히 하면 위 사진 크기로 맞춰지고 ↶ 한 번에 돌아간다', async ({page}) => {
    await open(page, doc(para('윗글'), img(1, 120), img(2, 200), para('아랫글')));
    await photo(page, 1).click();
    await page.getByRole('group', {name: '사진 놓기'}).getByRole('button', {name: '옆 사진과 나란히'}).click();
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p1,p2]', '아랫글']);
    expect(await widths(page)).toEqual({p1: 120, p2: 120});
    const b = await boxes(page);
    expect(Math.abs(b[0].h - b[1].h)).toBeLessThanOrEqual(1);
    await page.keyboard.press('Control+z');
    await expect.poll(() => shape(page)).toEqual(['윗글', 'p1', 'p2', '아랫글']);
    expect(await widths(page)).toEqual({p1: 120, p2: 200});
  });
});

test.describe('폰 412 꾹 눌러 끌어 붙이기도 같은 크기 맞춤', () => {
  test.use({viewport: {width: 412, height: 800}, hasTouch: true, isMobile: true});
  test('꾹 눌러 끌어 붙이면 붙인 직후 두 사진 크기가 대상에 맞춰진다', async ({page}) => {
    await open(page, doc(para('윗글'), img(1, 200), img(2, 120), para('아랫글')));
    const a0 = await photo(page, 0).boundingBox(), t = await photo(page, 1).boundingBox();
    const a = {x: a0.x + a0.width / 2, y: a0.y + a0.height / 2}, e = {x: t.x + t.width - 8, y: t.y + t.height / 2};
    await page.evaluate(async ([a, e]) => {
      const target = document.elementFromPoint(a.x, a.y);
      const ev = (type, x, y, el) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1}));
      ev('pointerdown', a.x, a.y, target);
      await new Promise(r => setTimeout(r, 650));
      for (let i = 1; i <= 8; i++) ev('pointermove', a.x + (e.x - a.x) * i / 8, a.y + (e.y - a.y) * i / 8, document.elementFromPoint(a.x + (e.x - a.x) * i / 8, a.y + (e.y - a.y) * i / 8) || target);
      ev('pointerup', e.x, e.y, document.elementFromPoint(e.x, e.y) || target);
    }, [a, e]);
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p2,p1]', '아랫글']);
    const w = await widths(page);
    expect(w.p1).toBe(w.p2);
  });
});
