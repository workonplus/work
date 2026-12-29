// RBP1(2026-12-10 사용자 "pc에서 하단 탭을 보여주면 어떡해"): [읽기] 아래 막대 [읽을 거리 · 저장한 글 · 밑줄 · 메모]는 폰 틀(760px 이하 — 하단바가 있는 폭)에만 있다.
// PC 틀(761px~, '화면 크기 작게' 폴드 884 포함)은 왼쪽 메뉴 [읽기] 아래 줄 넷(RLN1)이 같은 일을 하므로 막대가 문서에 한 번도 들어가지 않는다(숨김이 아니라 없음).
// 폰 412·펼친 폴드 690은 그대로 막대. 창 폭이 바뀌면(폴드 펼침·창 크기) 같은 판정으로 넣고 뺀다. 서버는 흉내(자료는 예시).
import { test, expect } from '@playwright/test';
import {navClick} from './helpers/shell-navigation.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { NOTE_CELLS } from './helpers/note-view.mjs';

const current = page => page.evaluate(() => window.KPTURouter?.current);
const navRow = (page, item) => page.locator(`#appView > .app-nav [data-nav-sub="note"] [data-read-bar-item="${item}"]`);
const bar = page => page.locator('[data-read-bar]');
const pick = page => page.locator('[data-read-pick]:visible');

// 막대가 문서에 한 번이라도 들어갔는지(보였다 숨은 경우도 잡는다).
async function watchBar(page) {
  await page.addInitScript(() => {
    window.__rbpSeen = 0;
    new MutationObserver(() => { if (document.querySelector('[data-read-bar]')) window.__rbpSeen++; })
      .observe(document, { subtree: true, childList: true });
  });
}

for (const width of [1280, 884]) test(`PC 틀 ${width}: 네 화면(읽을 거리·추천·아스날·저장한 글·밑줄·댓글) 모두 아래 막대가 없고, 왼쪽 [읽기] 아래 줄이 같은 일을 한다`, async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width, height: 860 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await watchBar(page);
  await openHome(page, { query: '?view=outside' });
  await expect.poll(() => current(page)).toBe('outside');
  await expect(navRow(page, 'saved')).toBeVisible(); // 884(좁은 PC 틀)는 첫 줄 '읽을 거리'를 칸 머리 [읽기]가 맡는다
  await expect(page.locator('#appView > .mobile-tabs')).toBeHidden();
  const none = async () => {
    await expect(bar(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.__rbpSeen)).toBe(0);
  };
  await none();
  // 머리 제목 고르기로 추천·아스날.
  for (const view of ['recs', 'arsenal']) {
    await pick(page).click();
    await page.locator(`#readPickMenu [data-read-pick-view="${view}"]`).click();
    await expect.poll(() => current(page)).toBe(view);
    await none();
  }
  // 왼쪽 아래 줄로 저장한 글·밑줄·메모·보드·달력·노트·읽을 거리.
  for (const [item, view, nv] of [['saved', 'reading', null], ['marks', 'basket', 'highlight'], ['board', 'basket', 'board'], ['calendar', 'basket', 'calendar'], ['note', 'basket', 'folder'], ['feed', 'recs', null]]) {
    // '읽을 거리' = 늘 추천(P10 — 마지막에 아스날을 봤어도). 그 줄이 안 보이는 폭(884)은 칸 머리 [읽기]가 맡는다(첫 하위 화면).
    if (await navRow(page, item).isVisible()) await navRow(page, item).click();
    else { await navClick(page.locator('#appView > .app-nav [data-nav-sub="note"] [data-read-bar-item="feed"]')); await expect.poll(() => current(page)).toMatch(/^(outside|recs|arsenal)$/); await none(); continue; }
    await expect.poll(() => current(page)).toBe(view);
    await expect.poll(() => new URL(page.url()).searchParams.get('nv')).toBe(nv);
    await none();
  }
  // 막대 몫 끝 여백이 남지 않는다(PC 틀에는 막대가 없으므로).
  const pad = await page.locator('#recsView').evaluate(el => parseFloat(getComputedStyle(el).paddingBottom));
  expect(pad).toBeLessThan(44);
  expect(errors).toEqual([]);
});

for (const width of [412, 690]) test(`폰 틀 ${width}: 아래 막대 여섯 칸은 그대로(하단바 바로 위)`, async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width, height: 860 });
  await openHome(page, { query: '?view=outside' });
  await expect.poll(() => current(page)).toBe('outside');
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).locator('.ds-seg-btn')).toHaveText(NOTE_CELLS);
  const b = await bar(page).boundingBox(), tabs = await page.locator('#appView > .mobile-tabs').boundingBox();
  expect(b.y + b.height).toBeLessThanOrEqual(tabs.y + 0.5);
  expect(b.y + b.height).toBeGreaterThan(tabs.y - 4);
});

test('창 폭이 바뀌면(폴드 펼침 690 → PC 1280 → 폰 412) 막대를 빼고 다시 넣는다', async ({ page }) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 690, height: 860 });
  await openHome(page, { query: '?view=reading&tab=marks' }); // 옛 주소 = 노트 안 [밑줄·댓글]
  await expect.poll(() => current(page)).toBe('basket');
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).locator('[aria-pressed="true"]')).toHaveText(['밑줄·댓글']);
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect(bar(page)).toHaveCount(0);
  await expect(navRow(page, 'marks')).toBeVisible();
  await page.setViewportSize({ width: 412, height: 860 });
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).locator('[aria-pressed="true"]')).toHaveText(['밑줄·댓글']);
});
