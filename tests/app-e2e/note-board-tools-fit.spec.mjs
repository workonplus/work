import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { mkdirSync } from 'node:fs';

// S69-09 (사용자 11/24 07:46 "노트보드 쪽에 글상자랑 더하기버튼 버튼 전체 여기 뭔가 겹쳐져 있고 잘려져 있는 느낌"):
// BOARD-세로막대(요청 #3642 머리줄 B 나안, 시안 docs/design/approved/board-tools-vertical.md): 넣기 단추는 판 왼쪽 위 세로 막대(.nb-rail),
// 보기 단추는 판 오른쪽 위 한 줄(.nb-view). 아래 옛 설명은 가로 한 줄 시절 원인 기록.
// 보드 판 오른쪽 위 단추 묶음 [+ 글 상자][－][＋][전체](S69-33부터 [맞추기]). 원인: 공용 .icon-btn 고정 폭(32px)이 그대로 남아 [+ 글 상자](글자 약 56px)가
// 32px 칸을 넘쳐 옆 [－]를 덮고, [－]의 왼쪽 구분선이 '글'과 '상자' 사이를 가로질렀다. 단추 폭을 글자에 맞추고(줄바꿈 없음),
// 누르는 자리(높이 44px)는 이웃 단추끼리 겹치지 않게 했다. 폰 390·412, 폴드 펼침 884, PC 1280에서 잰다. 이름은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const SHOTS = 'test-results/ui-audit/note-board-tools';

async function openEmptyBoard(page, width) {
  await page.setViewportSize({ width, height: 860 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // S69-83: [전체]가 없으므로 보드가 없으면 판·도구 줄 대신 빈 안내 — 빈 보드 하나를 열어 잰다.
  await installViewPrefsServer(page, { note_view: 'board', note_boards: [{ id: 'btools01', name: '빈 보드' }], note_board: 'btools01' });
  await openHome(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fulfill({ status: 500, json: {} }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_board_texts', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_board_links', r => r.fulfill({ json: [] }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-note-board] .nb-rail')).toBeVisible();
  return errors;
}

// 묶음 하나(.nb-rail 또는 .nb-view)의 단추·글자·누르는 자리(::after)를 화면 좌표로 잰다.
const measure = (page, sel) => page.evaluate(sel => {
  const box = document.querySelector('[data-note-board]');
  const group = box.querySelector(sel), scroll = box.querySelector('[data-nb-scroll]');
  const rect = el => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width, h: b.height }; };
  const buttons = [...group.querySelectorAll('button')].filter(btn => !btn.hidden).map(btn => {
    const range = document.createRange(); range.selectNodeContents(btn);
    const text = range.getBoundingClientRect(), own = rect(btn), after = getComputedStyle(btn, '::after');
    const cx = (own.l + own.r) / 2, cy = (own.t + own.b) / 2;
    // 위·아래 끝 1px 안쪽과 바깥 오른쪽 6px(누르는 자리)를 누르면 이 단추가 받는가 — 누르는 자리가 이웃 단추를 덮지 않는지 실제 자리로 본다.
    const at = (x, y) => document.elementFromPoint(x, y)?.closest('button') === btn;
    const edges = { top: at(cx, own.t + 1), bottom: at(cx, own.b - 1), outR: at(own.r + 6, cy) }; // 왼쪽 바깥은 판 가장자리(PC는 옆 칸 크기 손잡이)라 오른쪽만
    return { label: btn.getAttribute('aria-label') || btn.textContent.trim(), own, edges, text: { l: text.left, r: text.right, t: text.top, b: text.bottom },
      hit: { l: own.l + parseFloat(after.left), r: own.r - parseFloat(after.right), h: parseFloat(after.height) }, top: document.elementFromPoint(cx, cy)?.closest('button') === btn,
      wraps: text.height > own.h };
  });
  return { group: rect(group), scroll: rect(scroll), buttons, overflow: getComputedStyle(group).overflowX !== 'visible' || getComputedStyle(group).overflowY !== 'visible' }; // 밀리는(스크롤) 묶음이 아님
}, sel);
const RAIL = ['상자 더하기', '글자 넣기', '도형 넣기', '선 넣기', '이미지 넣기', '파일 넣기', '노트 붙이기'];
const VIEW = ['작게', '보드 비율 100% · 누르면 비율 선택', '크게', '맞추기 — 카드가 모두 보이게', '전체 화면'];
const inside = (a, b) => a.l >= b.l - 0.5 && a.r <= b.r + 0.5 && a.t >= b.t - 0.5 && a.b <= b.b + 0.5;
const cross = (a, b) => a.l < b.r - 0.5 && b.l < a.r - 0.5 && a.t < b.b - 0.5 && b.t < a.b - 0.5;

for (const width of [390, 412, 884, 1280]) {
  test(`보드 도구: 왼쪽 세로 막대(넣기 7개)·오른쪽 위 보기 줄(5개)이 겹침·잘림·밀림 없이 판 안쪽에 있다 (${width})`, async ({ page }) => {
    const errors = await openEmptyBoard(page, width);
    const rail = await measure(page, '.nb-rail'), view = await measure(page, '.nb-view');
    expect(rail.buttons.map(b => b.label)).toEqual(RAIL);
    expect(view.buttons.map(b => b.label)).toEqual(VIEW);
    // 막대는 판 왼쪽 위, 보기 줄은 오른쪽 위 — 둘 다 판 테두리 안쪽 여백 4px 이상, 서로 겹치지 않고, 밀리는(넘치는) 묶음 없음.
    expect(rail.group.l - rail.scroll.l).toBeGreaterThanOrEqual(4);
    expect(rail.group.t - rail.scroll.t).toBeGreaterThanOrEqual(4);
    expect(view.scroll.r - view.group.r).toBeGreaterThanOrEqual(4);
    expect(view.group.t - view.scroll.t).toBeGreaterThanOrEqual(4);
    expect(rail.group.w).toBeLessThanOrEqual(34); // 얇은 막대(시안: 폭 약 30px)
    expect(rail.group.h).toBeGreaterThan(rail.group.w * 4); // 세로
    expect(cross(rail.group, view.group)).toBe(false);
    expect(rail.overflow).toBe(false);
    expect(view.overflow).toBe(false);
    for (const [g, m] of [['rail', rail], ['view', view]]) for (const [i, b] of m.buttons.entries()) {
      expect(inside(b.own, m.group), `${b.label} 묶음 안`).toBe(true);
      expect(b.text.l).toBeGreaterThanOrEqual(b.own.l - 0.5);
      expect(b.text.r).toBeLessThanOrEqual(b.own.r + 0.5);
      expect(b.wraps).toBe(false);
      expect(b.own.w).toBeGreaterThanOrEqual(28);
      expect(b.own.h).toBeGreaterThanOrEqual(28);
      expect(b.top, `${b.label} 가운데가 가려짐`).toBe(true);
      const next = m.buttons[i + 1];
      if (!next) continue;
      if (g === 'rail') {
        // 세로: 아래 단추와 사각형 교차 0, 누르는 자리는 막대 바깥 좌우로 넓어 44px 이상, 위아래로는 넓히지 않는다(이웃과 안 겹침).
        expect(b.own.b).toBeLessThanOrEqual(next.own.t + 0.5);
        expect(b.hit.r - b.hit.l).toBeGreaterThanOrEqual(44);
        expect(b.edges, `${b.label} 위·아래 끝은 이 단추, 막대 바깥 오른쪽도 이 단추`).toEqual({ top: true, bottom: true, outR: true });
        expect(Math.abs(b.own.w - b.own.h)).toBeLessThanOrEqual(1); // 정사각
      } else {
        expect(b.own.r).toBeLessThanOrEqual(next.own.l + 0.5);
        expect(b.hit.h).toBeGreaterThanOrEqual(44);
        expect(b.hit.r).toBeLessThanOrEqual(next.hit.l + 0.5);
      }
    }
    // [－]·[＋]가 실제로 눌린다(가려져 있지 않음).
    const zoom = () => page.locator('[data-note-board]').getAttribute('data-nb-zoom-now').then(Number);
    const before = await zoom();
    await page.locator('[data-note-board] [data-nb-zoom="-1"]').click();
    await expect.poll(zoom).toBeLessThan(before);
    await page.locator('[data-note-board] [data-nb-zoom="1"]').click();
    await expect.poll(zoom).toBeCloseTo(before, 2);
    mkdirSync(SHOTS, { recursive: true });
    const s = await page.locator('[data-note-board] [data-nb-scroll]').boundingBox();
    await page.screenshot({ path: `${SHOTS}/${width}.png`, clip: { x: s.x, y: Math.max(0, s.y - 48), width: s.width, height: Math.min(360, s.height + 48) } });
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 412]) {
  test(`폰: 넣기 단추가 옆으로 밀지 않아도 다 보이고, [도형]을 누르면 펼친 줄이 막대 오른쪽에 막대를 가리지 않고 열린다 (${width})`, async ({ page }) => {
    const errors = await openEmptyBoard(page, width);
    for (const sel of ['[data-nb-add-text]', '[data-nb-add-label]', '[data-nb-insert-open="shape"]', '[data-nb-insert-open="line"]', '[data-nb-add-image]', '[data-nb-add-file]', '[data-nb-add-note]', '[data-nb-full]'])
      await expect(page.locator(`[data-note-board] ${sel}`)).toBeInViewport({ ratio: 1 });
    const shape = page.locator('[data-note-board] [data-nb-insert-open="shape"]');
    await shape.click();
    await expect(shape).toHaveAttribute('aria-expanded', 'true');
    const row = page.locator('[data-note-board] [data-nb-insert="shape"]');
    await expect(row).toBeVisible();
    const r = await row.boundingBox(), railBox = await page.locator('[data-note-board] .nb-rail').boundingBox();
    expect(r.x).toBeGreaterThanOrEqual(railBox.x + railBox.width);
    expect(r.x + r.width).toBeLessThanOrEqual(width + 0.5);
    expect(errors).toEqual([]);
  });
}
test('PC 1280: [노트 붙이기]를 누르면 노트 고르기 창이 열린다', async ({ page }) => {
  const errors = await openEmptyBoard(page, 1280);
  await page.locator('[data-nb-add-note]').click();
  await expect(page.locator('dialog.nbb-pick')).toBeVisible();
  expect(errors).toEqual([]);
});
