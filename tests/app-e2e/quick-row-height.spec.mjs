import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

// NOTE-입력줄높이(S71-67, 2026-11-26 사용자 결정 — 시안 B 변형 'B인데 위로 화살표는 추가로'):
// 빠른 입력 줄(home-quick.js 한 부품)은 CAMPOS(요청 4407)부터 [입력칸(안 왼쪽 클립 = 첨부, 안 오른쪽 아래 ⤢)] + 칸 아래 줄 오른쪽 [추가](글자 단추).
// 두 칸은 폰 390·폴드 884·PC 1280 모두 같은 높이(±1px). 따로 있던 [📎 첨부] 단추는 없고 클립은 입력칸 안에 있다.
// NQ1(2026-12-09): 노트 목록 입력 줄은 지웠다 — 남은 [할 일] 입력 줄을 본다(공용 규칙 한 곳, ui-standard.css 'NOTE-입력줄높이').
test.use({ hasTouch: true });
const WIDTHS = [390, 884, 1280];

// 한 줄 칸들의 높이·자리: 입력칸, 칸 밖 단추들(폴더·추가·종류), 칸 안 클립.
const rowBoxes = (page, root) => page.locator(root).first().evaluate(box => {
  const r = el => { if (!el || el.hidden) return null; const b = el.getBoundingClientRect(); return b.width ? { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom } : null; };
  const entry = box.querySelector('.home-quick-entry');
  return {
    input: r(entry.querySelector('[data-quick-input]')),
    save: r(entry.querySelector('[data-quick-save]')),
    folder: r(entry.querySelector('[data-quick-folder]')),
    kind: r(entry.querySelector('[data-quick-kind]')),
    clip: r(box.querySelector('[data-basket-clip]')),
    clipInsideInput: !!box.querySelector('.home-quick-input-wrap [data-basket-clip]'),
    outsideClip: !!entry.querySelector(':scope > [data-quick-file-picker]'),
  };
});
const sameHeight = (boxes, keys) => {
  const hs = keys.map(k => boxes[k]?.h).filter(Boolean);
  expect(hs.length).toBe(keys.length);
  expect(Math.max(...hs) - Math.min(...hs)).toBeLessThanOrEqual(1);
};
const inside = (inner, outer) => inner.x >= outer.x - 0.5 && inner.r <= outer.r + 0.5 && inner.y >= outer.y - 0.5 && inner.b <= outer.b + 0.5;

// 같은 부품을 쓰는 다른 입력 줄: 칸 밖 단추와 입력칸이 같은 높이, 클립은 칸 안.
for (const width of WIDTHS) test(`같은 입력 줄([할 일])도 같은 높이 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  // QUICK-입력정리(2026-11-28): 홈·잊지 말기 손 입력칸은 지웠다 — [할 일] 화면 입력 줄을 본다.
  let b;
  // [할 일] 화면.
  await page.evaluate(() => window.KPTURouter.go('tasks'));
  const tasks = '#tasksView .home-quick[data-home-quick]';
  await expect(page.locator(`${tasks} [data-quick-input]`)).toBeVisible();
  await expect(page.locator(`${tasks} [data-quick-file-picker]`)).toBeVisible();
  b = await rowBoxes(page, tasks);
  expect(b.input.h).toBe(40); expect(inside(b.save, b.input)).toBe(true); // QUICK-추가칸안(2026-12-27): 입력칸 40px, [추가]는 칸 안 오른쪽 끝
  expect(b.outsideClip).toBe(false); expect(inside(b.clip, b.input)).toBe(true);
  expect(errors).toEqual([]);
});
