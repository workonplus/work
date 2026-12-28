// 생활 › 습관에서 그 습관의 그날 기록 칸을 연다. 걷기·달리기는 홈 줄에 칩이 없어(2026-12-28 사용자 결정, HV10) 그 칸을 보는 시험은 이 길로 간다.
import { expect } from '@playwright/test';
import { gotoRepeatDetail, REPEAT_TODAY } from './repeat-server.mjs';
// 홈 줄에 칩으로 서는 습관 수(저절로 들어오는 걸음·거리 습관은 빠진다).
export const homeCount = tracks => tracks.filter(t => !['steps', 'distance'].includes(t.shape) && !t.archived_at).length;
// 홈 줄이 다 그려졌는가: 칩이 하나도 없을 수 있으므로 [›](습관이 없으면 [+ 습관])까지 기다린다.
export async function homeLineReady(page, tracks) {
  const line = page.locator('#journalRoot [data-journal-repeat]');
  await expect(line.locator('[data-repeat-open], [data-repeat-new]')).toBeVisible();
  await expect(line.locator('[data-repeat-chip]')).toHaveCount(homeCount(tracks));
}
export const dayPanel = page => page.locator('#habitsView [data-repeat-pick-panel]');
export async function openDayPanel(page, id, day = REPEAT_TODAY) {
  await page.evaluate(() => window.KPTURouter.go('habits'));
  await expect(page.locator(`#habitsView [data-repeat-card="${id}"], #habitsView [data-repeat-item="${id}"]`)).toBeVisible();
  const item = await gotoRepeatDetail(page.locator('#habitsView'), id);
  await item.locator(`[data-repeat-day="${day}"]`).click();
  await expect(dayPanel(page)).toBeVisible();
  return dayPanel(page);
}
