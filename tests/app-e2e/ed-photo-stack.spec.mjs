// S87-03 사진 묶음 ② 나: (1) 사진 위·아래에 끌어 붙이기(미리보기·위아래 개수 제한 없음), (2) 위아래 묶음은 같은 크기 칸으로 정돈,
// (3) 세로 4줄 넘으면 '+N장 펼치기'로 접기(편집기·읽기 화면 같음), (4) 묶음 크기를 손잡이로 끌기(PC 마우스·폰 손가락, 최소·최대 한계).
// 노트·일기가 같은 공용 편집기를 쓰므로 공용 편집기 시험 문서로 본다. 합성 데이터만.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';

const fixture = `${appOrigin}/tests/app-e2e/ed-editor-fixture.html`;
const img = (i, row) => ({type: 'image', attrs: {src: `share:p${i}`, alt: '', ...(row == null ? {width: 200} : {row})}});
const para = text => ({type: 'paragraph', attrs: {style: 'body'}, content: [{type: 'text', text}]});
const doc = content => ({v: 'ed1', doc: {type: 'doc', content}});
const SINGLES = doc([para('윗글'), img(1), img(2), img(3), para('아랫글')]);
// p1~pN을 한 칸씩 세로로 쌓은 묶음(N줄)
const column = n => doc([para('윗글'), {type: 'photo_row', content: Array.from({length: n}, (_, i) => img(i + 1, i))}, para('아랫글')]);
// 위아래 묶음의 모양: [p2/0,p1/1] = p2는 0째 줄, p1은 1째 줄
const shape = page => page.evaluate(() => window.ed.getValue().doc.content.map(n => (n.type === 'image' ? 'p' + n.attrs.src.slice(-1) : n.type === 'photo_row' ? '[' + n.content.map(c => 'p' + c.attrs.src.slice(-1) + (c.attrs.row == null ? '' : '/' + c.attrs.row)).join(',') + ']' : n.content?.[0]?.text)));
async function open(page, d) {
  await page.goto(`${fixture}?photos=1&blocks=off&doc=${encodeURIComponent(JSON.stringify(d))}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('.ed-input .ed-photo-img').first()).toBeVisible();
}
const photo = (page, n) => page.locator('.ed-input .ed-photo').nth(n);
// 마우스로 사진 n을 사진 m의 (x비율, y비율) 자리까지 끌어 놓는다(놓기 전에 미리보기를 확인하려면 hold).
async function dragMouse(page, from, to, fx, fy, {hold = false} = {}) {
  await photo(page, from).click();
  const g = await page.locator('.ed-grip').boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  const t = await photo(page, to).boundingBox();
  await page.mouse.move(t.x + t.width * fx, t.y + t.height * fy, {steps: 10});
  if (!hold) await page.mouse.up();
  return t;
}
const sizes = page => page.locator('.ed-input .ed-photo-row .ed-photo').evaluateAll(els => els.filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top)}; }));

test.describe('PC 1280 위아래 붙이기', () => {
  test.use({viewport: {width: 1280, height: 800}});

  test('사진 아래 가장자리에 끌면 미리보기가 뜨고, 놓으면 위아래로 붙는다', async ({page}) => {
    await open(page, SINGLES);
    const t = await dragMouse(page, 0, 1, 0.5, 0.95, {hold: true});
    const pv = page.locator('.ed-join-preview');
    await expect(pv).toBeVisible();
    await expect(pv).toHaveAttribute('data-ed-vert', '1');
    const pb = await pv.boundingBox();
    expect(pb.y + pb.height).toBeGreaterThan(t.y + t.height - 3); // 아래쪽 반이 붙을 자리
    expect(pb.y).toBeGreaterThan(t.y + t.height / 2 - 4);
    await page.mouse.up();
    await expect(pv).toBeHidden();
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p2/0,p1/1]', 'p3', '아랫글']);
    // 끌어 붙인 사진이 같은 크기 칸으로 놓였다
    const z = await sizes(page);
    expect(z).toHaveLength(2);
    expect(z[0].w).toBe(z[1].w); expect(z[0].h).toBe(z[1].h);
    expect(z[1].y).toBeGreaterThan(z[0].y + z[0].h - 2); // 위아래
    expect(Math.abs(z[1].x - z[0].x)).toBeLessThan(2);
  });

  test('위쪽 가장자리면 그 사진 위에 붙고, 위아래 개수는 제한 없이 이어서 쌓인다', async ({page}) => {
    await open(page, SINGLES);
    await dragMouse(page, 2, 1, 0.5, 0.05); // p3 → p2 위
    await expect.poll(() => shape(page)).toEqual(['윗글', 'p1', '[p3/0,p2/1]', '아랫글']);
    await dragMouse(page, 0, 2, 0.5, 0.95); // p1 → 묶음의 아랫줄(p2) 아래
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p3/0,p2/1,p1/2]', '아랫글']);
    const z = await sizes(page);
    expect(new Set(z.map(s => s.w)).size).toBe(1); expect(new Set(z.map(s => s.h)).size).toBe(1);
    // 되돌리기 한 번 = 방금 붙인 한 동작
    await page.locator('.ed-input').click({position: {x: 5, y: 5}});
    await page.evaluate(() => window.ed.getValue());
  });

  test('옆 붙임은 같은 줄에 들어가고, 묶음 안 사진을 따로 빼면 줄 번호가 사라진다', async ({page}) => {
    await open(page, doc([para('윗글'), {type: 'photo_row', content: [img(1, 0), img(2, 1)]}, img(3), para('아랫글')]));
    await dragMouse(page, 2, 1, 0.95, 0.5); // p3 → p2 오른쪽(2째 줄)
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p1/0,p2/1,p3/1]', '아랫글']);
    const z = await sizes(page);
    expect(z[1].y).toBe(z[2].y); // 같은 줄
    expect(z[2].x).toBeGreaterThan(z[1].x);
    expect(z[0].w).toBe(z[2].w);
  });

  test('줄 사이에 끼우면 그 줄 바로 아래에 새 줄이 생긴다', async ({page}) => {
    await open(page, doc([para('윗글'), {type: 'photo_row', content: [img(1, 0), img(2, 0), img(3, 1)]}, img(4), para('아랫글')]));
    await dragMouse(page, 3, 0, 0.5, 0.95); // p4 → p1(0째 줄) 아래
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p1/0,p2/0,p4/1,p3/2]', '아랫글']);
  });
});

test.describe('접기와 읽기 화면', () => {
  test.use({viewport: {width: 1280, height: 800}});

  test('세로 4줄 넘으면 처음 4줄만 보이고 +N장 펼치기로 그 자리에서 펼친다(편집기)', async ({page}) => {
    await open(page, column(6));
    const vis = () => page.locator('.ed-input .ed-photo-row .ed-photo').evaluateAll(els => els.filter(e => e.offsetParent).length);
    expect(await vis()).toBe(4);
    const more = page.locator('.ed-input .ed-stack-more');
    await expect(more).toHaveText('+2장 펼치기');
    await more.click();
    expect(await vis()).toBe(6);
    await expect(more).toHaveText('접기');
    await more.click();
    expect(await vis()).toBe(4);
    // 4줄 이하는 접기 단추가 없다
    await open(page, column(4));
    await expect(page.locator('.ed-input .ed-stack-more')).toBeHidden();
  });

  test('읽기 화면(공유 페이지도 같은 그림)이 같은 칸·같은 접기를 그린다', async ({page}) => {
    await open(page, column(6));
    await page.evaluate(() => { window.renderOut(); });
    const out = page.locator('#out');
    const vis = () => out.locator('.ed-photo-row .ed-photo').evaluateAll(els => els.filter(e => e.offsetParent).length);
    expect(await vis()).toBe(4);
    const more = out.locator('.ed-stack-more');
    await expect(more).toHaveText('+2장 펼치기');
    const z = await out.locator('.ed-photo-row .ed-photo').evaluateAll(els => els.filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
    expect(new Set(z.map(String)).size).toBe(1);
    await more.click();
    expect(await vis()).toBe(6);
    await more.click();
    expect(await vis()).toBe(4);
  });

  test('줄 번호가 없는 옛 한 줄 묶음은 그대로(칸 틀·접기 없음), 읽기 화면에 칸 틀이 없다', async ({page}) => {
    await open(page, doc([para('윗글'), {type: 'photo_row', content: [img(1), img(2), img(3)]}, para('아랫글')]));
    await expect(page.locator('.ed-input .ed-stack-wrap')).toHaveCount(0);
    await expect(page.locator('.ed-input > .ed-photo-row, .ed-input .ed-photo-row').first()).toBeVisible();
    await page.evaluate(() => { window.renderOut(); });
    await expect(page.locator('#out .ed-photo-row.ed-stack')).toHaveCount(0);
  });
});

test.describe('묶음 크기 끌기', () => {
  test.use({viewport: {width: 1280, height: 800}});
  const TWO = doc([para('윗글'), {type: 'photo_row', content: [img(1, 0), img(2, 0), img(3, 1)]}, para('아랫글')]);
  const tileOf = page => page.evaluate(() => window.ed.getValue().doc.content.find(n => n.type === 'photo_row').attrs?.tile ?? null);

  test('오른쪽 아래 모서리를 끌면 한 칸 크기가 바뀌어 저장되고, 모든 칸이 같은 크기로 같이 변한다', async ({page}) => {
    await open(page, TWO);
    await photo(page, 0).click();
    const grab = page.locator('.ed-input .ed-stack-grab-corner');
    await expect(grab).toBeVisible();
    const before = (await sizes(page))[0].w;
    const gb = await grab.boundingBox();
    await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
    await page.mouse.down();
    await page.mouse.move(gb.x + gb.width / 2 - 100, gb.y + gb.height / 2, {steps: 8});
    await page.mouse.up();
    const z = await sizes(page);
    expect(z[0].w).toBeLessThan(before - 40);
    expect(new Set(z.map(s => s.w)).size).toBe(1); expect(new Set(z.map(s => s.h)).size).toBe(1);
    expect(await tileOf(page)).toBe(z[0].w);
  });

  test('가장자리 손잡이도 되고, 최소(72)·최대(480) 아래 위로는 줄거나 커지지 않는다', async ({page}) => {
    await open(page, TWO);
    await photo(page, 0).click();
    const edge = page.locator('.ed-input .ed-stack-grab-edge');
    await expect(edge).toBeVisible();
    let b = await edge.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x - 900, b.y + b.height / 2, {steps: 8});
    await page.mouse.up();
    expect(await tileOf(page)).toBe(72);
    await photo(page, 0).click();
    b = await edge.boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 1500, b.y + b.height / 2, {steps: 8});
    await page.mouse.up();
    expect(await tileOf(page)).toBeLessThanOrEqual(480);
    expect(await tileOf(page)).toBeGreaterThan(300);
  });

  test('끌다가 Esc면 크기가 그대로다', async ({page}) => {
    await open(page, TWO);
    await photo(page, 0).click();
    const grab = page.locator('.ed-input .ed-stack-grab-corner'), before = (await sizes(page))[0].w;
    const gb = await grab.boundingBox();
    await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
    await page.mouse.down();
    await page.mouse.move(gb.x - 80, gb.y, {steps: 6});
    await page.keyboard.press('Escape');
    await page.mouse.up();
    expect((await sizes(page))[0].w).toBe(before);
    expect(await tileOf(page)).toBeNull();
  });

  test('저장된 칸 크기는 읽기 화면에서도 같은 크기다', async ({page}) => {
    await open(page, doc([{type: 'photo_row', attrs: {tile: 150}, content: [img(1, 0), img(2, 0), img(3, 1)]}]));
    await page.evaluate(() => { window.renderOut(); });
    const z = await page.locator('#out .ed-photo-row .ed-photo').evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().width)));
    expect(z).toEqual([150, 150, 150]);
    expect((await sizes(page))[0].w).toBe(150);
  });
});

test.describe('폰 412 손가락', () => {
  test.use({viewport: {width: 412, height: 800}, hasTouch: true, isMobile: true});
  const touch = (page, steps) => page.evaluate(async steps => {
    const ev = (type, x, y, el) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1}));
    const start = steps[0], target = document.elementFromPoint(start.x, start.y);
    ev('pointerdown', start.x, start.y, target);
    for (const s of steps.slice(1)) {
      if (s.wait) { await new Promise(r => setTimeout(r, s.wait)); continue; }
      ev(s.up ? 'pointerup' : 'pointermove', s.x, s.y, s.up ? (document.elementFromPoint(s.x, s.y) || target) : target);
      await new Promise(r => setTimeout(r, 16));
    }
  }, steps);

  test('꾹 눌러 끌어 다른 사진 아래에 붙이면 위아래 묶음이 되고 칸이 같은 크기다', async ({page}) => {
    await open(page, SINGLES);
    const a0 = await photo(page, 0).boundingBox();
    const a = {x: a0.x + a0.width / 2, y: a0.y + a0.height / 2};
    // 꾹 누르면 메뉴·손잡이가 떠 화면이 조금 밀릴 수 있으니, 붙일 자리는 누른 뒤에 다시 잰다.
    const seen = await page.evaluate(async a => {
      const ev = (type, x, y, el) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1}));
      const target = document.elementFromPoint(a.x, a.y);
      ev('pointerdown', a.x, a.y, target);
      await new Promise(r => setTimeout(r, 650));
      const t = document.querySelectorAll('.ed-input .ed-photo')[1].getBoundingClientRect();
      const e = {x: t.left + t.width / 2, y: t.bottom - 6};
      for (let i = 1; i <= 8; i++) { const x = a.x + (e.x - a.x) * i / 8, y = a.y + (e.y - a.y) * i / 8; ev('pointermove', x, y, document.elementFromPoint(x, y) || target); await new Promise(r => setTimeout(r, 16)); }
      const pv = document.querySelector('.ed-join-preview'), gh = document.querySelector('.ed-drag-ghost-photo');
      const out = {preview: !!pv && !pv.hidden, vert: pv?.dataset.edVert, ghost: !!gh};
      ev('pointerup', e.x, e.y, document.elementFromPoint(e.x, e.y) || target);
      return out;
    }, a);
    expect(seen).toEqual({preview: true, vert: '1', ghost: true});
    await expect.poll(() => shape(page)).toEqual(['윗글', '[p2/0,p1/1]', 'p3', '아랫글']);
    const z = await sizes(page);
    expect(z[0].w).toBe(z[1].w); expect(z[0].h).toBe(z[1].h);
  });

  test('손가락으로 모서리 손잡이를 끌어도 크기가 바뀐다(손잡이는 손가락 크기)', async ({page}) => {
    await open(page, doc([para('윗글'), {type: 'photo_row', content: [img(1, 0), img(2, 1)]}, para('아랫글')]));
    await photo(page, 0).tap();
    const grab = page.locator('.ed-input .ed-stack-grab-corner');
    await expect(grab).toBeVisible();
    const gb = await grab.boundingBox();
    expect(gb.width).toBeGreaterThanOrEqual(28);
    const before = (await sizes(page))[0].w;
    const c = {x: gb.x + gb.width / 2, y: gb.y + gb.height / 2};
    await touch(page, [c, {x: c.x - 30, y: c.y}, {x: c.x - 60, y: c.y}, {x: c.x - 80, y: c.y, up: true}]);
    const after = (await sizes(page))[0].w;
    expect(after).toBeLessThan(before - 30);
    expect(await page.evaluate(() => window.ed.getValue().doc.content.find(n => n.type === 'photo_row').attrs.tile)).toBe(after);
  });
});
