import { test, expect } from '@playwright/test';
import { boardFixture, nbNode } from './helpers/note-board-fixture.mjs';
import { screenFind } from './helpers/screen-find.mjs';

// S71-52 ② NOTE-큰생각지도 보기 기능(사용자 2026-11-26 19:58 "광범위한 생각지도 … 무한정 뻗어나가는", docs/design/note-board-mindmap.md 11절):
// ④ 아주 작게 줄이면 큰 가지(뿌리·첫 가지)만 글자, 그 아래는 흐린 막대 ⑤ 미니맵(오른쪽 아래, 접기·이번 접속 기억, 누르면 그 자리로, 폰 기본 접힘)
// ⑥ 맨 위 '노트에서 찾기'가 보드 주제도 맞춤(띄어쓰기 무시) → 누르면 그 주제로·접힌 가지 펴기 ⑦ 주제 막대 […] '이 가지만 보기' · [전체 보기]. 글은 지어낸 것.
const BID = 'bmapv001';
const SEED = [
  { id: 'R', board_id: BID, body: '큰 주제', x: 300, y: 300, font: 4 },
  { id: 'A', board_id: BID, body: '가지 하나', parent_id: 'R', ord: 0, side: 1 },
  { id: 'A1', board_id: BID, body: '작은 잎', parent_id: 'A', ord: 0 },
  { id: 'B', board_id: BID, body: '가지 둘', parent_id: 'R', ord: 1, side: -1, collapsed: true },
  { id: 'B1', board_id: BID, body: '숨은 낱말', parent_id: 'B', ord: 0 },
  { id: 'Z', board_id: BID, body: '멀리 주제', x: 7000, y: 5000, font: 4 },
];
const tx = (page, id) => page.locator(`[data-nb-texts] [data-nb-text="${id}"]`);
const zoomOut = async (page, steps) => { const s = await page.locator('[data-note-board] [data-nb-scroll]').boundingBox(); await page.mouse.move(s.x + s.width / 2, s.y + s.height / 2); await page.keyboard.down('Control'); for (let i = 0; i < Math.abs(steps); i++) await page.mouse.wheel(0, steps > 0 ? 200 : -200); await page.keyboard.up('Control'); };
// 그 상자가 판 칸 안에 다 보이나(화면 밖 상자는 붙어 있지 않으므로 없으면 거짓).
const inScroll = (page, l) => l.evaluateAll(els => { const el = els[0]; if (!el) return false; const s = document.querySelector('[data-note-board] [data-nb-scroll]').getBoundingClientRect(), b = el.getBoundingClientRect(); return b.left >= s.left && b.top >= s.top && b.right <= s.right && b.bottom <= s.bottom; });

test('④ 멀리 보기: 아주 작게 줄이면 큰 가지만 글자(화면에서 읽히는 크기), 그 아래는 흐린 막대, 다시 키우면 모든 글 (1280)', async ({ page }) => {
  const { errors } = await boardFixture(page, 1280, { bid: BID, seed: SEED });
  const box = page.locator('[data-note-board]');
  await expect(box).not.toHaveAttribute('data-nb-far', '');
  await page.locator('[data-note-board] [data-nb-fit]').click();
  await zoomOut(page, 6);
  await expect(box).toHaveAttribute('data-nb-far', '');
  const look = id => tx(page, id).evaluate(el => ({ ink: getComputedStyle(el.querySelector('.nb-tx')).color, label: getComputedStyle(el, '::after').content, deep: el.hasAttribute('data-deep'), op: getComputedStyle(el).opacity, s: getComputedStyle(el, '::after').transform }));
  const root = await look('R'), branch = await look('A'), leaf = await look('A1');
  expect(root.label).toBe('"큰 주제"'); expect(branch.label).toBe('"가지 하나"');
  expect(leaf.deep).toBe(true); expect(leaf.label).toBe('none'); expect(leaf.ink).toBe('rgba(0, 0, 0, 0)'); expect(Number(leaf.op)).toBeLessThan(0.6);
  expect(root.s).not.toBe('none'); // 큰 가지 글자는 키운 글자(scale)
  // 다시 키우면 모든 글이 보인다.
  await zoomOut(page, -6);
  await expect(box).not.toHaveAttribute('data-nb-far', '');
  const back = await look('A1');
  expect(back.ink).not.toBe('rgba(0, 0, 0, 0)'); expect(back.label).toBe('none'); expect(Number(back.op)).toBe(1);
  expect(errors).toEqual([]);
});

test('⑤ 미니맵: PC 기본 펼침 · 누르면 그 자리로 · 접기·펴기는 이번 접속 기억 (1280)', async ({ page }) => {
  const { errors } = await boardFixture(page, 1280, { bid: BID, seed: SEED });
  const body = page.locator('[data-note-board] [data-nb-mini-body]');
  await expect(body).toBeVisible();
  await expect(page.locator('[data-note-board] [data-nb-mini]')).toHaveAttribute('data-nb-mini-count', '6');
  await expect(page.locator('[data-note-board] [data-nb-mini-view]')).toBeVisible();
  expect(await inScroll(page, tx(page, 'Z'))).toBe(false);
  // 멀리 주제(판 오른쪽 아래 끝)는 미니맵 오른쪽 아래 끝 근처 — 누르면 그 자리가 화면 가운데로.
  const c = await body.boundingBox();
  await page.mouse.click(c.x + c.width - 12, c.y + c.height - 12);
  await expect.poll(() => inScroll(page, tx(page, 'Z'))).toBe(true);
  // 접기·다시 펴기(저장 없음 — 서버·기기에 쓰지 않는다).
  await page.locator('[data-note-board] [data-nb-mini-toggle]').click();
  await expect(body).toBeHidden();
  await page.locator('[data-note-board] [data-nb-mini-toggle]').click();
  await expect(body).toBeVisible();
  expect(errors).toEqual([]);
});

test('⑤ 미니맵: 폰은 기본 접힘, 펴면 보임 (390)', async ({ page }) => {
  await boardFixture(page, 390, { bid: BID, seed: SEED });
  await expect(page.locator('[data-note-board] [data-nb-mini-toggle]')).toBeVisible();
  await expect(page.locator('[data-note-board] [data-nb-mini-body]')).toBeHidden();
  await page.locator('[data-note-board] [data-nb-mini-toggle]').click();
  await expect(page.locator('[data-note-board] [data-nb-mini-body]')).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`⑥ 보드 안 찾기: 맨 위 찾기가 주제를 띄어쓰기 없이도 맞추고, 누르면 그 주제로 가며 접힌 가지를 편다 (${width})`, async ({ page }) => {
    const { errors, textRows } = await boardFixture(page, width, { bid: BID, seed: SEED });
    await expect(tx(page, 'B1')).toHaveCount(0); // 접힌 가지 안
    const find = await screenFind(page);
    await find.fill('숨은낱말');
    const list = page.locator('[data-note-board] [data-nb-finds]');
    await expect(list).toBeVisible();
    await expect(list.locator('[data-nb-find-go]')).toHaveText(['숨은 낱말']);
    await list.locator('[data-nb-find-go="B1"]').click();
    await expect.poll(() => textRows.find(t => t.id === 'B').collapsed).toBe(false);
    await expect(nbNode(page, '숨은 낱말')).toBeVisible();
    await expect.poll(() => inScroll(page, tx(page, 'B1'))).toBe(true);
    await expect(tx(page, 'B1')).toHaveClass(/nb-sel/);
    await find.fill('멀리');
    await expect(list.locator('[data-nb-find-go]')).toHaveText(['멀리 주제']);
    await list.locator('[data-nb-find-go="Z"]').click();
    await expect.poll(() => inScroll(page, tx(page, 'Z'))).toBe(true);
    await find.fill('');
    await expect(list).toBeHidden();
    expect(errors).toEqual([]);
  });
}

test('⑦ 이 가지만 보기: 고른 주제와 그 아래만 또렷하게, 나머지는 흐리게 · [전체 보기]로 돌아오기 (1280)', async ({ page }) => {
  const { errors } = await boardFixture(page, 1280, { bid: BID, seed: SEED });
  await tx(page, 'A').locator('.nb-tx').click();
  const bar = page.locator('[data-nb-bar]');
  await bar.locator('[data-nb-bar-open="more"]').click();
  await bar.locator('[data-nb-focus]').click();
  const focusbar = page.locator('[data-note-board] [data-nb-focusbar]');
  await expect(focusbar).toBeVisible();
  await expect(focusbar).toContainText('이 가지만 보는 중');
  const op = id => tx(page, id).evaluate(el => Number(getComputedStyle(el).opacity));
  expect(await op('A')).toBe(1); expect(await op('A1')).toBe(1);
  expect(await op('R')).toBeLessThan(0.3);
  expect(await page.locator('[data-note-board] [data-nb-card]').evaluate(el => Number(getComputedStyle(el).opacity))).toBeLessThan(0.3);
  await focusbar.locator('[data-nb-focus-all]').click();
  await expect(focusbar).toBeHidden();
  expect(await op('R')).toBe(1);
  await expect(page.locator('[data-note-board]')).not.toHaveAttribute('data-nb-focus', '');
  expect(errors).toEqual([]);
});

// ---- 검증 판정 남은 문제 4건(2026-12-05): 떠 있는 줄끼리·가까운 큰 가지 이름표끼리 겹침, 화면 아래로 넘친 판의 미니맵 ----
const DENSE = [
  { id: 'R', board_id: BID, body: '큰 주제', x: 300, y: 300, font: 4 },
  ...['하나', '둘', '셋', '넷', '다섯', '여섯'].map((n, i) => ({ id: `K${i}`, board_id: BID, body: `가지 ${n}`, parent_id: 'R', ord: i, side: i % 2 ? -1 : 1 })),
  { id: 'K0a', board_id: BID, body: '작은 잎', parent_id: 'K0', ord: 0 },
];
// 두 칸(선택자)이 화면에서 겹치나(둘 다 보일 때만).
const overlap = (page, a, b) => page.evaluate(([a, b]) => { const A = document.querySelector(a)?.getBoundingClientRect(), B = document.querySelector(b)?.getBoundingClientRect(); return !!(A && B && A.width && B.width && A.left < B.right && A.right > B.left && A.top < B.bottom && A.bottom > B.top); }, [a, b]);
const fitAndWait = async page => { await page.locator('[data-note-board] [data-nb-fit]').click(); await page.waitForTimeout(400); };

for (const width of [1280, 412]) {
  test(`⑧ 판 왼쪽 위 떠 있는 줄(이 가지만 보는 중 · 찾은 상자 목록)은 도구 줄·서로 가리지 않는다 (${width})`, async ({ page }) => {
    const { errors } = await boardFixture(page, width, { bid: BID, seed: DENSE });
    await fitAndWait(page);
    await tx(page, 'K0').locator('.nb-tx').click();
    const bar = page.locator('[data-nb-bar]');
    await bar.locator('[data-nb-bar-open="more"]').click();
    await bar.locator('[data-nb-focus]').click();
    await expect(page.locator('[data-nb-focusbar]')).toBeVisible();
    const find = await screenFind(page);
    await find.fill('가지');
    await expect(page.locator('[data-nb-finds]')).toBeVisible();
    for (const [a, b] of [['[data-nb-focusbar]', '.nb-rail'], ['[data-nb-finds]', '.nb-rail'], ['[data-nb-focusbar]', '.nb-view'], ['[data-nb-finds]', '.nb-view'], ['[data-nb-focusbar]', '[data-nb-finds]']]) expect(await overlap(page, a, b), `${a} × ${b}`).toBe(false);
    expect(errors).toEqual([]);
  });

  test(`⑨ 상자를 하나 고른 채 보드 안 찾기를 해도 상자 막대가 찾은 상자 목록을 가리지 않는다 (${width})`, async ({ page }) => {
    const { errors } = await boardFixture(page, width, { bid: BID, seed: DENSE });
    await fitAndWait(page);
    await tx(page, 'K0').locator('.nb-tx').click();
    await expect(page.locator('[data-nb-bar]')).toBeVisible();
    const find = await screenFind(page);
    await find.fill('가지');
    await expect(page.locator('[data-nb-finds]')).toBeVisible();
    await expect(page.locator('[data-nb-bar]')).toBeVisible();
    expect(await overlap(page, '[data-nb-bar]', '[data-nb-finds]')).toBe(false);
    expect(await overlap(page, '[data-nb-bar]', '.nb-rail')).toBe(false);
    expect(await overlap(page, '[data-nb-bar]', '.nb-view')).toBe(false);
    // 찾기를 끝내면 막대는 고른 상자 곁으로 돌아온다(목록이 없으니 비킬 곳도 없음).
    await find.fill('');
    await expect(page.locator('[data-nb-finds]')).toBeHidden();
    await expect(page.locator('[data-nb-bar]')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('⑩ 4%로 멀리 볼 때 가까운 큰 가지 이름표끼리 겹치지 않는다(덜 중요한 이름표는 숨김) · 키우면 다시 보인다 (1280)', async ({ page }) => {
  const { errors } = await boardFixture(page, 1280, { bid: BID, seed: DENSE });
  await fitAndWait(page);
  await zoomOut(page, 8);
  await expect(page.locator('[data-note-board]')).toHaveAttribute('data-nb-far', '');
  const labels = () => page.evaluate(() => [...document.querySelectorAll('[data-nb-texts] [data-far-label]')].filter(el => !el.hasAttribute('data-far-hide')).map(el => {
    const r = el.getBoundingClientRect(), a = getComputedStyle(el, '::after'), s = new DOMMatrix(a.transform).a, w = parseFloat(a.width) * s, h = parseFloat(a.height) * s, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    return { id: el.dataset.nbText, l: cx - w / 2, r: cx + w / 2, t: cy - h / 2, b: cy + h / 2 };
  }));
  const shown = await labels();
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.map(x => x.id)).toContain('R'); // 가장 윗단계(뿌리)가 먼저 남는다
  for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
    const a = shown[i], b = shown[j];
    expect(a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t, `${a.id} × ${b.id}`).toBe(false);
  }
  expect(await page.locator('[data-nb-texts] [data-far-hide]').count()).toBeGreaterThan(0);
  await zoomOut(page, -8);
  await expect(page.locator('[data-note-board]')).not.toHaveAttribute('data-nb-far', '');
  expect(await page.locator('[data-nb-texts] [data-far-hide]').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('⑪ 보드가 화면 아래로 넘치는 크기(1280×1000)에서도 미니맵은 화면 안에 다 들어온다', async ({ page }) => {
  const { errors } = await boardFixture(page, 1280, { bid: BID, seed: SEED });
  // NQ1(2026-12-09): 노트 입력 줄이 없어져 이 크기에서 판이 화면 안에 딱 들어오게 됐다(아래끝 998 < 1000). 이 시험이 지키는 조건
  // (판이 화면 아래로 넘칠 때도 미니맵은 화면 안)은 그대로 보도록, 판 칸 높이를 화면보다 크게 잡는다(미니맵 자리는 CSS sticky라 그대로 따라온다).
  await page.locator('[data-nb-scroll]').evaluate(el => { el.style.height = (innerHeight + 200) + 'px'; });
  const m = await page.locator('[data-nb-mini]').boundingBox();
  const vh = page.viewportSize().height, s = await page.locator('[data-nb-scroll]').boundingBox();
  expect(s.y + s.height).toBeGreaterThan(vh); // 이 화면에서는 판이 화면 아래로 넘친다(미니맵이 판 끝에 붙어 있으면 잘리던 조건)
  expect(m.y + m.height).toBeLessThanOrEqual(vh);
  expect(m.y).toBeGreaterThanOrEqual(0);
  // 펼친 지도 몸통도 화면 안.
  const body = await page.locator('[data-nb-mini-body]').boundingBox();
  expect(body.y + body.height).toBeLessThanOrEqual(vh);
  expect(errors).toEqual([]);
});

// FIXE-4566(merge 줄 흔들림): 상자 목록이 카드보다 늦게 오면, 보드를 열자마자 누른 [맞추기]가 카드만 보고 맞춰
// 늦게 온 상자가 판 밖(폰은 머리 줄 밑)에 남았다. 다 읽은 뒤 한 번 더 맞춘다.
test('⑫ 상자 목록이 늦게 와도 바로 누른 [맞추기]가 상자까지 판 안에 보이게 한다 (412)', async ({ page }) => {
  const { errors } = await boardFixture(page, 412, { bid: BID, seed: DENSE, open: false });
  let release; const late = new Promise(r => { release = r; });
  await page.route(u => u.pathname === '/rest/v1/app_note_board_texts', async r => { if (r.request().method() === 'GET') await late; return r.fallback(); });
  await page.locator('[data-read-bar-item="board"]:visible').click();
  await expect(page.locator('[data-note-board] [data-nb-card]')).toHaveCount(1);
  await page.locator('[data-note-board] [data-nb-fit]').click();
  release();
  for (const id of ['R', 'K0', 'K1']) await expect.poll(() => inScroll(page, tx(page, id))).toBe(true);
  await tx(page, 'K0').locator('.nb-tx').click(); // 머리 줄이 가리지 않는다
  await expect(page.locator('[data-nb-bar]')).toBeVisible();
  expect(errors).toEqual([]);
});

// 2026-12-30 사용자 요청: 화면을 많이 줄이면 미니맵의 전체 범위도 넓어져 칸이 작게 보이고, 지금 보이는 네모가 그 안에 든다.
const miniLook = page => page.locator('[data-note-board] [data-nb-mini-body]').evaluate(body => {
  const c = body.querySelector('canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const v = body.querySelector('[data-nb-mini-view]'), n = k => parseFloat(v.style[k]);
  return { ink: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, view: { x: n('left'), y: n('top'), w: n('width'), h: n('height') }, W: c.width, H: c.height };
});
for (const width of [1280, 412]) {
  test(`⑬ 미니맵: 화면을 많이 줄이면 칸들이 작아지고 보이는 네모가 전체 안에 든다 · 키우면 네모가 작아진다 · 끄는 동안 지도는 그대로 (${width})`, async ({ page }) => {
    const { errors } = await boardFixture(page, width, { bid: BID, seed: SEED.map(s => (s.id === 'Z' ? { ...s, x: 1500, y: 1100 } : s)) });
    if (width < 760) await page.locator('[data-note-board] [data-nb-mini-toggle]').click();
    const now = page.locator('[data-note-board]');
    await page.locator('[data-note-board] [data-nb-fit]').click();
    // [맞추기]는 바로 그려진다 — 칸 그림이 지도에 넓게 놓일 때까지 본다.
    await expect.poll(async () => (await miniLook(page)).ink.w).toBeGreaterThan(60);
    const fit = await miniLook(page);
    await zoomOut(page, 40);
    await expect(now).toHaveAttribute('data-nb-zoom-now', '0.04');
    await expect.poll(async () => (await miniLook(page)).ink.w).toBeLessThan(fit.ink.w / 2);
    const far = await miniLook(page);
    // 보이는 네모가 전체 네모 안(테두리에 붙지 않음)이고 칸들을 모두 품는다.
    expect(far.view.x).toBeGreaterThanOrEqual(4); expect(far.view.y).toBeGreaterThanOrEqual(4);
    expect(far.view.x + far.view.w).toBeLessThanOrEqual(far.W - 4); expect(far.view.y + far.view.h).toBeLessThanOrEqual(far.H - 4);
    expect(far.ink.x).toBeGreaterThanOrEqual(far.view.x); expect(far.ink.y).toBeGreaterThanOrEqual(far.view.y);
    expect(far.ink.x + far.ink.w).toBeLessThanOrEqual(far.view.x + far.view.w); expect(far.ink.y + far.ink.h).toBeLessThanOrEqual(far.view.y + far.view.h);
    // 다시 키우면 전체는 칸을 감싼 범위로 돌아오고 네모만 작아진다.
    await page.locator('[data-note-board] [data-nb-fit]').click();
    await zoomOut(page, -8);
    await expect.poll(async () => (await miniLook(page)).view.w).toBeLessThan(fit.view.w / 2);
    const near = await miniLook(page);
    expect(near.ink.w).toBeGreaterThan(far.ink.w * 2);
    // 끄는 동안에는 지도(칸 자리)가 움직이지 않고 네모만 따라온다. 놓아도 네모는 전체 안에 있다.
    const b = await page.locator('[data-note-board] [data-nb-mini-body]').boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down();
    const held = await miniLook(page);
    await page.mouse.move(b.x + b.width - 4, b.y + b.height - 4, { steps: 6 });
    const moved = await miniLook(page);
    expect(moved.ink).toEqual(held.ink); expect(moved.view.x).toBeGreaterThan(held.view.x);
    await page.mouse.up();
    const done = await miniLook(page);
    expect(done.view.x + done.view.w).toBeLessThanOrEqual(done.W); expect(done.view.y + done.view.h).toBeLessThanOrEqual(done.H);
    expect(errors).toEqual([]);
  });
}

test('⑭ 미니맵: 휠로 옮기거나 창 크기를 바꾼 바로 그 자리에서도 접었다 편 것과 같은 그림이다 (1280)', async ({ page }) => {
  // 가로로 넓은 보드: 위아래로 옮기면 축척은 같고 놓는 자리(ox·oy)만 바뀐다.
  const wide = [['P', 0, 300], ['Q', 2000, 200], ['S', 4000, 500]].map(([id, x, y]) => ({ id, board_id: BID, body: `주제 ${id}`, x, y, font: 4 }));
  const { errors } = await boardFixture(page, 1280, { bid: BID, seed: wide });
  await page.setViewportSize({ width: 1280, height: 1000 });
  const toggle = page.locator('[data-note-board] [data-nb-mini-toggle]');
  const frames = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const look = async () => { await frames(); return miniLook(page); };
  const fresh = async () => { await toggle.click(); await toggle.click(); return look(); };
  const over = async () => { const b = await page.locator('[data-note-board] [data-nb-scroll]').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); };
  for (const steps of [5, 4, 3]) {
    await over();
    let last = null;
    for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, 200); last = await look(); }
    expect(last).toEqual(await fresh());
  }
  // 많이 줄인 채 창을 좁히면 보이는 네모도 바로 그만큼 바뀐다.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await zoomOut(page, 40);
  const big = await look();
  await page.setViewportSize({ width: 1280, height: 1000 });
  await expect.poll(async () => (await look()).view.w).toBeLessThan(big.view.w);
  expect(await look()).toEqual(await fresh());
  expect(errors).toEqual([]);
});

test('⑮ 멀리 보기 이름표: 긴 글은 잘린 자리에 …이 붙고, 짧은 글은 그대로 (1280)', async ({ page }) => {
  const long = '가나다라마바사아자차'.repeat(5), { errors } = await boardFixture(page, 1280, { bid: BID, seed: SEED.map(r => (r.id === 'Z' ? { ...r, body: long } : r)) });
  await page.locator('[data-note-board] [data-nb-fit]').click();
  await zoomOut(page, 6);
  await expect(page.locator('[data-note-board]')).toHaveAttribute('data-nb-far', '');
  const label = id => tx(page, id).evaluate(el => getComputedStyle(el, '::after').content);
  expect(await label('Z')).toBe(`"${long.slice(0, 39)}…"`);
  expect(await label('R')).toBe('"큰 주제"');
  expect(errors).toEqual([]);
});
