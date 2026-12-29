import { failRead } from './helpers/fail-read.mjs';
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { plantMapServer, plants, pinned, shape, BOARD_HOME, BOARD_OFFICE, PL, HOME, OFFICE, GOOD, BAD, note, U } from './helpers/plant-map-server.mjs';

// 식물 › 장소 그림(요청 #4187, 설계 docs/design/plants.md 5절, 확정 docs/design/approved/plants.md B①): 장소마다 배치도 하나, 상태 색 동그라미 + 첫 글자 + 번호 점.
// 마우스 끌기·손가락 꾹 눌러 끌기·화살표로 옮기기, 놓을 식물, 그림 수정(네모·동그라미·글자), 되돌리기·실패, 뒤로가기 한 겹씩, 새로고침 제자리. 가짜 서버·가짜 식물만.
const SIZES = [['PC 1280', 1280, 900, false], ['폰 412', 412, 860, true], ['폰 360', 360, 780, true], ['폴드 접힘 344', 344, 780, true]];
const view = page => page.locator('#plantsView');
const stage = page => view(page).locator('[data-lpm-stage]');
const pin = (page, n) => view(page).locator(`[data-lpm-pin][data-lpm-id="${U(n)}"]`);
const rest = (page, n) => view(page).locator(`.lpm-rest[data-lpm-id="${U(n)}"]`);
const toggle = page => view(page).locator('[data-lp-map]');
const shapeEl = (page, id) => view(page).locator(`[data-lpm-shape="${id}"]`);
const garden3 = () => { const [a, b, c, d] = plants();
  a.props = { ...a.props, [PL.kind]: '몬스테라', [PL.state]: GOOD }; c.props = { ...c.props, [PL.kind]: '다육', [PL.state]: BAD };
  return [pinned(a, BOARD_HOME, 200, 200), pinned(b, BOARD_OFFICE, 500, 300), pinned(c, BOARD_HOME, 700, 450), d, note(U(210), '가상 율마', U(1), { props: { [PL.no]: 'P-004', [PL.place]: HOME } })]; };
const drawn = () => [shape('bed', BOARD_HOME, { x: 60, y: 60, w: 400, h: 300, color: 0, body: '가상 화단' }), shape('desk', BOARD_OFFICE, { body: '가상 책상' })];

async function open(page, width, height, { map = true, query = '?view=plants', ...server } = {}) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = plantMapServer(page, { notes: garden3(), shapes: drawn(), ...server });
  await openHome(page, { menuLayout: null, query, beforeLoad: srv.install });
  await expect(view(page).locator('[data-lw-new]')).toBeVisible();
  if (map) { await toggle(page).click(); await expect(stage(page)).toBeVisible(); }
  return { ...srv, errors };
}
const mid = async l => { const b = await l.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
// 판 위 자리(1000 × 700) → 화면 자리.
const onStage = async (page, x, y) => { const b = await stage(page).boundingBox(); return { x: b.x + b.width * x / 1000, y: b.y + b.height * y / 700 }; };
async function mouseDrag(page, from, to, { drop = true } = {}) { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(from.x + 10, from.y + 4); await page.mouse.move(to.x, to.y, { steps: 4 }); if (drop) await page.mouse.up(); }
async function finger(page) { const c = await page.context().newCDPSession(page), send = (type, p) => c.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] }); return { down: p => send('touchStart', p), move: p => send('touchMove', p), up: () => send('touchEnd') }; }
const near = (got, x, y, by = 8) => { expect(Math.abs(got.x - x)).toBeLessThanOrEqual(by); expect(Math.abs(got.y - y)).toBeLessThanOrEqual(by); };

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('[그림]: 바탕과 점을 함께 한 번에 그리고, 그 장소 식물만 상태 색·첫 글자·번호로, 가로 넘침 없음', async ({ page }) => {
    let go; const wait = new Promise(r => { go = r; });
    const srv = await open(page, width, height, { map: false }); srv.m.hold = wait;
    await toggle(page).click();
    await expect(view(page).locator('[data-lpm-place]')).toHaveCount(2); await expect(stage(page)).toHaveCount(0); // 바탕을 받기 전에는 점만 먼저 보이지 않는다
    go(); await expect(stage(page)).toBeVisible();
    await expect(stage(page).locator('.lpm-shape')).toHaveCount(1); await expect(stage(page)).toContainText('가상 화단'); await expect(stage(page)).not.toContainText('가상 책상');
    await expect(view(page).locator('[data-lpm-pin]')).toHaveCount(2);
    await expect(pin(page, 201)).toHaveText('몬P-001'); await expect(pin(page, 203)).toHaveText('다P-003');
    const colors = await view(page).locator('[data-lpm-pin] .lpm-dot').evaluateAll(els => els.map(e => getComputedStyle(e).borderTopColor)); expect(new Set(colors).size).toBe(2);
    await expect(view(page).locator('.lpm-rest')).toHaveText(['가가상 율마']);
    const dot = await mid(pin(page, 201).locator('.lpm-dot')), want = await onStage(page, 200, 200); expect(Math.hypot(dot.x - want.x, dot.y - want.y)).toBeLessThan(2);
    const box = await stage(page).boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(width); expect(Math.abs(box.width / box.height - 1000 / 700)).toBeLessThan(.02);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await view(page).locator('[data-lpm-place]').nth(1).click();
    await expect(view(page).locator('[data-lpm-pin]')).toHaveCount(1); await expect(stage(page)).toContainText('가상 책상');
    expect(srv.s.writes).toEqual([]); expect(srv.m.calls).toEqual([]); expect(srv.errors).toEqual([]);
  });

  test('점 끌기: 놓은 자리가 저장되고 다른 칸은 그대로, [되돌리기]로 제자리', async ({ page }) => {
    const srv = await open(page, width, height), before = structuredClone(srv.s.notes.find(n => n.id === U(201)));
    const from = await mid(pin(page, 201).locator('.lpm-dot')), to = await onStage(page, 600, 150);
    if (touch) { const f = await finger(page); await f.down(from); await expect(pin(page, 201)).toHaveClass(/is-held/); await f.move({ x: from.x + 14, y: from.y }); await f.move(to); await f.up(); }
    else await mouseDrag(page, from, to);
    await expect.poll(() => srv.pinOnServer(U(201), BOARD_HOME)?.x).toBeGreaterThan(500);
    near(srv.pinOnServer(U(201), BOARD_HOME), 600, 150);
    const now = srv.s.notes.find(n => n.id === U(201)); expect(now.metadata.folder_id).toBe(before.metadata.folder_id); expect(now.props).toEqual(before.props); expect(now.updated_at).toBe(before.updated_at);
    await expect(view(page).locator('.lw-detail')).toBeHidden(); // 끌기 뒤에 열리지 않는다
    await page.getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => srv.pinOnServer(U(201), BOARD_HOME)).toEqual({ x: 200, y: 200, r: 0, z: 0 });
    const back = await mid(pin(page, 201).locator('.lpm-dot')); expect(Math.hypot(back.x - from.x, back.y - from.y)).toBeLessThan(2); expect(srv.errors).toEqual([]);
  });

  test('놓을 식물: 끌어 놓으면 그 자리에, 누르면 빈자리에. 메뉴 [그림에서 빼기]로 다시 놓을 식물', async ({ page }) => {
    const srv = await open(page, width, height), from = await mid(rest(page, 210).locator('.lpm-dot')), to = await onStage(page, 480, 560);
    if (touch) { const f = await finger(page); await f.down(from); await expect(rest(page, 210)).toHaveClass(/is-held/); await f.move({ x: from.x, y: from.y - 14 }); await f.move(to); await f.up(); }
    else await mouseDrag(page, from, to);
    await expect(pin(page, 210)).toBeVisible(); await expect.poll(() => srv.pinOnServer(U(210), BOARD_HOME)).not.toBeNull(); near(srv.pinOnServer(U(210), BOARD_HOME), 480, 560);
    await expect(view(page).locator('[data-lpm-tray]')).toHaveCount(0);
    if (touch) { const f = await finger(page), p = await mid(pin(page, 210).locator('.lpm-dot')); await f.down(p); await expect(pin(page, 210)).toHaveClass(/is-held/); await f.up(); }
    else await pin(page, 210).click({ button: 'right' });
    await page.getByRole('button', { name: '그림에서 빼기' }).click();
    await expect(rest(page, 210)).toBeVisible(); await expect.poll(() => srv.pinOnServer(U(210), BOARD_HOME)).toBeNull();
    await rest(page, 210).click(); await expect(pin(page, 210)).toBeVisible(); await expect.poll(() => srv.pinOnServer(U(210), BOARD_HOME)).not.toBeNull(); expect(srv.errors).toEqual([]);
  });

  test('그림 수정: 네모를 넣어 이름·색을 정하고 옮기고 키우고 지운다. 장소 보드는 한 번만 만든다', async ({ page }) => {
    const srv = await open(page, width, height, { shapes: [] });
    await view(page).locator('[data-lpm-edit]').click(); await view(page).locator('[data-lpm-add="rect"]').click();
    await expect(shapeEl(page, 'S1')).toHaveAttribute('aria-pressed', 'true'); await expect.poll(() => srv.m.boards.map(b => [b.id, b.name])).toEqual([[BOARD_HOME, '집 거실']]);
    const text = view(page).locator('[data-lpm-text]'); await text.fill('가상 선반'); await text.press('Enter');
    await expect(shapeEl(page, 'S1')).toHaveText('가상 선반'); await expect.poll(() => srv.m.shapes[0].body).toBe('가상 선반');
    await view(page).locator('[data-lpm-tone="0"]').click(); await expect.poll(() => srv.m.shapes[0].color).toBe(0);
    const was = { ...srv.m.shapes[0] }, from = await mid(shapeEl(page, 'S1')), to = await onStage(page, 200, 150);
    const drag = async (a, b) => { if (!touch) return mouseDrag(page, a, b); const f = await finger(page); await f.down(a); await f.move({ x: a.x + 14, y: a.y }); await f.move(b); await f.up(); };
    await drag(from, to); await expect.poll(() => srv.m.shapes[0].x).toBeLessThan(was.x - 100); near({ x: srv.m.shapes[0].x + was.w / 2, y: srv.m.shapes[0].y + was.h / 2 }, 200, 150, 25);
    const grip = await mid(shapeEl(page, 'S1').locator('[data-lpm-grip]')), far = await onStage(page, 560, 400);
    await drag(grip, far); await expect.poll(() => srv.m.shapes[0].w).toBeGreaterThan(was.w); expect(srv.m.shapes[0].h).toBeGreaterThan(was.h);
    await view(page).locator('[data-lpm-add="label"]').click(); await expect.poll(() => srv.m.shapes.length).toBe(2); expect(srv.m.boards).toHaveLength(1);
    await view(page).locator('[data-lpm-delete]').click(); await expect.poll(() => srv.m.shapes.length).toBe(1);
    await page.getByRole('button', { name: '되돌리기' }).click(); await expect.poll(() => srv.m.shapes.length).toBe(2);
    await view(page).locator('[data-lpm-done]').click(); await expect(view(page).locator('[data-lpm-shape]')).toHaveCount(0); await expect(stage(page).locator('.lpm-shape')).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0); expect(srv.errors).toEqual([]);
  });

  test('뒤로가기: 그림 수정 → 그림 → 목록, 한 겹씩', async ({ page }) => {
    const srv = await open(page, width, height); await view(page).locator('[data-lpm-edit]').click(); await expect(view(page).locator('[data-lpm-done]')).toBeVisible();
    await page.goBack(); await expect(view(page).locator('[data-lpm-edit]')).toBeVisible();
    await page.goBack(); await expect(view(page).locator('.lw-grid')).toBeVisible(); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('plants');
    await expect.poll(() => new URL(page.url()).searchParams.get('map')).toBeNull(); expect(srv.errors).toEqual([]);
  });

  test('새로고침해도 보던 장소의 그림이 처음부터 나온다', async ({ page }) => {
    await open(page, width, height); await view(page).locator('[data-lpm-place]').nth(1).click(); await expect.poll(() => new URL(page.url()).searchParams.get('map')).toBe(OFFICE);
    await page.reload(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 }); await expect(stage(page)).toContainText('가상 책상'); await expect(view(page).locator('.lw-grid')).toHaveCount(0);
    await page.goBack(); await expect(view(page).locator('.lw-grid')).toBeVisible();
  });
});

test.describe('폰 손가락', () => {
  test.use({ hasTouch: true });
  test('점을 누르면 아래 판에 요약, 상태를 바꾸면 점 색도, [열기] 뒤 뒤로가기는 그림', async ({ page }) => {
    const srv = await open(page, 412, 860); await pin(page, 201).click();
    const sheet = page.locator('#lifePlantBrief'); await expect(sheet).toContainText('P-001'); await expect(sheet.getByRole('button', { name: '좋음' })).toHaveAttribute('aria-pressed', 'true');
    const color = () => pin(page, 201).locator('.lpm-dot').evaluate(e => getComputedStyle(e).borderTopColor), was = await color();
    await sheet.getByRole('button', { name: '나쁨' }).click(); await expect.poll(color).not.toBe(was); await expect.poll(() => srv.s.notes.find(n => n.id === U(201)).props[PL.state]).toBe(BAD);
    await sheet.getByRole('button', { name: '열기' }).click(); await expect(view(page).locator('[data-lw-title]')).toHaveValue('가상 몬스테라');
    await page.goBack(); await expect(stage(page)).toBeVisible(); await expect(pin(page, 201)).toBeFocused(); expect(srv.errors).toEqual([]);
  });
  test('꾹 누르지 않고 점 위에서 밀면 점은 그대로', async ({ page }) => {
    const srv = await open(page, 412, 860), f = await finger(page), p = await mid(pin(page, 201).locator('.lpm-dot'));
    await f.down(p); for (let i = 1; i < 6; i++) await f.move({ x: p.x, y: p.y + i * 20 }); await f.up();
    await page.waitForTimeout(600); expect(srv.pinOnServer(U(201), BOARD_HOME)).toEqual({ x: 200, y: 200, r: 0, z: 0 }); expect(srv.s.writes).toEqual([]); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('plants');
  });
  test('꾹 눌러 옆으로 끌어도 옆 탭으로 넘어가지 않는다', async ({ page }) => {
    const srv = await open(page, 412, 860), f = await finger(page), p = await mid(pin(page, 203).locator('.lpm-dot')), to = await onStage(page, 60, 450);
    await f.down(p); await expect(pin(page, 203)).toHaveClass(/is-held/); await f.move({ x: p.x - 40, y: p.y }); await f.move(to); await f.up();
    await expect.poll(() => srv.pinOnServer(U(203), BOARD_HOME)?.x).toBeLessThan(100); expect(await page.evaluate(() => window.KPTURouter.current)).toBe('plants');
  });
  test('그림 수정 중 고르지 않은 칸 위에서 민 것은 옮기기가 아니다', async ({ page }) => {
    const srv = await open(page, 412, 860); await view(page).locator('[data-lpm-edit]').click(); await expect(shapeEl(page, 'bed')).toBeVisible();
    const f = await finger(page), p = await mid(shapeEl(page, 'bed')); await f.down(p); await f.move({ x: p.x, y: p.y + 30 }); await f.move({ x: p.x, y: p.y + 60 }); await f.up();
    await page.waitForTimeout(300); expect(srv.m.calls).toEqual([]);
  });
});

test.describe('PC', () => {
  test('점을 누르면 오른쪽 칸에 열리고 그림은 그대로, 누른 점이 표시된다', async ({ page }) => {
    await open(page, 1280, 900); await pin(page, 203).click(); await expect(view(page).locator('[data-lw-title]')).toHaveValue('가상 선인장'); await expect(stage(page)).toBeVisible(); await expect(pin(page, 203)).toHaveClass(/is-on/);
    await page.keyboard.press('Escape'); await expect(view(page).locator('[data-lw-detail]')).toBeHidden(); await expect(stage(page)).toBeVisible();
    await page.keyboard.press('Escape'); await expect(view(page).locator('.lw-grid')).toBeVisible();
  });
  test('키보드: 화살표로 옮기면 멈춘 뒤 한 번 저장, 초점 그대로. Enter = 놓기, Shift+F10 = 메뉴', async ({ page }) => {
    const srv = await open(page, 1280, 900); await pin(page, 201).focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(() => srv.pinOnServer(U(201), BOARD_HOME)).toEqual({ x: 230, y: 250, r: 0, z: 0 }); expect(srv.s.writes).toHaveLength(1); await expect(pin(page, 201)).toBeFocused();
    await rest(page, 210).focus(); await page.keyboard.press('Enter'); await expect(pin(page, 210)).toBeFocused();
    await page.keyboard.press('Shift+F10'); await expect(page.getByRole('button', { name: '그림에서 빼기' })).toBeVisible();
  });
  test('끄는 중 Esc = 취소, 판 밖에 놓으면 그대로, 놓을 식물 줄에 놓으면 그림에서 빠짐', async ({ page }) => {
    const srv = await open(page, 1280, 900), from = await mid(pin(page, 201).locator('.lpm-dot'));
    await mouseDrag(page, from, await onStage(page, 800, 300), { drop: false }); await page.keyboard.press('Escape'); await page.mouse.up();
    const at = await mid(pin(page, 201).locator('.lpm-dot')); expect(Math.hypot(at.x - from.x, at.y - from.y)).toBeLessThan(2); await expect(stage(page)).toBeVisible();
    await mouseDrag(page, from, { x: 700, y: 40 }); expect(srv.s.writes).toEqual([]);
    await mouseDrag(page, from, await mid(rest(page, 210))); await expect(rest(page, 201)).toBeVisible(); await expect.poll(() => srv.pinOnServer(U(201), BOARD_HOME)).toBeNull();
  });
  test('저장하지 못하면 제자리로 돌아오고 알린다(점·바탕)', async ({ page }) => {
    const srv = await open(page, 1280, 900), from = await mid(pin(page, 201).locator('.lpm-dot')); srv.s.fail.add('patch');
    await mouseDrag(page, from, await onStage(page, 800, 300)); await expect(page.getByText('저장하지 못했어요')).toBeVisible();
    const at = await mid(pin(page, 201).locator('.lpm-dot')); expect(Math.hypot(at.x - from.x, at.y - from.y)).toBeLessThan(2);
    await view(page).locator('[data-lpm-edit]').click(); srv.m.fail.add('texts:POST'); await view(page).locator('[data-lpm-add="ellipse"]').click();
    await expect(page.getByText('그림을 저장하지 못했어요')).toBeVisible(); await expect(view(page).locator('[data-lpm-shape]')).toHaveCount(1);
  });
  test('바탕 키보드: 화살표 옮기기 · Shift+화살표 크기 · Delete 삭제, 이름을 쓰다 다른 칸을 눌러도 이름이 남고 그 칸이 골라진다', async ({ page }) => {
    const srv = await open(page, 1280, 900, { shapes: [...drawn(), shape('tab', BOARD_HOME, { x: 600, y: 300, w: 200, h: 200 })] });
    await view(page).locator('[data-lpm-edit]').click(); await shapeEl(page, 'bed').click(); await expect(shapeEl(page, 'bed')).toBeFocused();
    await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown');
    await expect.poll(() => { const s = srv.m.shapes.find(x => x.id === 'bed'); return [s.x, s.y, s.w, s.h]; }).toEqual([80, 60, 400, 310]);
    await view(page).locator('[data-lpm-text]').fill('새 이름'); await shapeEl(page, 'tab').click();
    await expect(shapeEl(page, 'tab')).toHaveAttribute('aria-pressed', 'true'); await expect(shapeEl(page, 'bed')).toHaveText('새 이름'); await expect.poll(() => srv.m.shapes.find(x => x.id === 'bed').body).toBe('새 이름');
    await shapeEl(page, 'tab').focus(); await page.keyboard.press('Delete'); await expect(shapeEl(page, 'tab')).toHaveCount(0); await expect.poll(() => srv.m.shapes.some(x => x.id === 'tab')).toBe(false);
    await page.keyboard.press('Escape'); await expect(view(page).locator('[data-lpm-edit]')).toBeVisible();
  });
  test('장소를 바꾼 식물은 옛 그림에서 빠지고 새 장소의 놓을 식물이 된다. 지난 식물·길에서 본 식물은 그림에 없다', async ({ page }) => {
    await open(page, 1280, 900); await pin(page, 201).click(); await view(page).locator('.lw-more-box > summary').click();
    await view(page).locator(`[data-lw-prop="${PL.place}"]`).selectOption(OFFICE); await expect(pin(page, 201)).toHaveCount(0);
    await view(page).locator('[data-lpm-place]').nth(1).click(); await expect(rest(page, 201)).toBeVisible();
    await view(page).locator('[data-lp-group="seen"]').click(); await expect(stage(page)).toHaveCount(0); await expect(toggle(page)).toHaveCount(0);
  });
  test('바탕을 못 읽으면 [다시], 바탕을 안 그린 장소는 빈 판에 점만', async ({ page }) => {
    const srv = await open(page, 1280, 900, { map: false, shapes: [] }); failRead(srv.m.fail, 'texts:GET'); await toggle(page).click();
    await view(page).locator('[data-lpm-retry]').click(); await expect(stage(page)).toBeVisible(); await expect(stage(page).locator('.lpm-shape')).toHaveCount(0); await expect(view(page).locator('[data-lpm-pin]')).toHaveCount(2);
  });
  test('다른 화면에 다녀오면 목록부터', async ({ page }) => {
    await open(page, 1280, 900); await page.evaluate(() => window.KPTURouter.go('habits')); await expect(page.locator('#habitsView')).toBeVisible(); await page.evaluate(() => window.KPTURouter.go('plants')); await expect(view(page).locator('.lw-grid')).toBeVisible();
  });
  test('장소를 적은 식물이 없으면 [그림] 단추가 없다', async ({ page }) => {
    await open(page, 1280, 900, { map: false, notes: [note(U(201), '가상 몬스테라', U(1), { props: { [PL.no]: 'P-001' } })] }); await expect(toggle(page)).toHaveCount(0);
  });
});

// 바탕 이름이 식물 점(동그라미·번호)에 가려지지 않는다: 점이 이름 자리에 있으면 이름이 그 칸의 빈 쪽으로 간다. 폭이 바뀌어도, 점을 치우면 제자리.
for (const [label, width, height] of SIZES) test(`바탕 이름: 점에 가려지지 않는다 (${label})`, async ({ page }) => {
  const notes = garden3(); notes[0] = pinned(notes[0], BOARD_HOME, 260, 72);
  const { errors } = await open(page, width, height, { notes });
  const name = view(page).locator('.lpm-shape', { hasText: '가상 화단' }), text = name.locator('.lpm-tx');
  const covered = async () => { const [t, p] = await Promise.all([text.boundingBox(), pin(page, 201).boundingBox()]); return t.x < p.x + p.width && p.x < t.x + t.width && t.y < p.y + p.height && p.y < t.y + t.height; };
  await expect(pin(page, 201)).toBeVisible();
  await expect(name).toHaveAttribute('data-name-at', 'bottom');
  expect(await covered()).toBe(false);
  const b = await name.boundingBox(), t = await text.boundingBox();
  expect(t.x).toBeGreaterThanOrEqual(b.x - 0.5); expect(t.y + t.height).toBeLessThanOrEqual(b.y + b.height + 0.5); // 이름은 그 칸 안에
  await page.setViewportSize({ width: width > 1000 ? 1000 : width + 60, height });
  await expect(name).toHaveAttribute('data-name-at', 'bottom'); expect(await covered()).toBe(false);
  expect(errors).toEqual([]);
});
