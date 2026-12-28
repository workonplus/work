import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T } from './helpers/repeat-server.mjs';
// HABITCHIPB(요청 #4527 뒤 폰 412 지적): ① 칩 글자 크기 = 바로 아래 열린 칸 글자 크기 ② 지금 열린 칩에 '열림' 표시(aria-expanded + 모양), 다시 누르면 꺼짐.
// '오늘 했음'(아이콘 색 진하게, data-rec)과 '지금 열림'(data-open, 글자 진하게 + 아래 짧은 줄)은 서로 다른 표시. 가짜 서버·가짜 이름만.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, name) => line(page).locator('[data-repeat-chip]', { hasText: name });
const TRACKS = [
  T('a', '걷기', { fields: { minutes: true } }),
  T('b', '근력 운동', { shape: 'sets', cadence: 'weekly_n', per_week: 3, sort: 1 }),
  T('m', '식사', { shape: 'meal', cadence: 'log', sort: 2 }),
  T('d', '음주', { shape: 'drink', cadence: 'log', sort: 3 }),
  T('r', '달리기', { fields: { minutes: true, memo: true }, sort: 4 }),
];
async function boot(page) {
  await page.setViewportSize({ width: 412, height: 915 });
  const srv = repeatServer(page, { tracks: TRACKS });
  await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(chip(page, '식사')).toBeVisible();
}
const fs = (loc) => loc.evaluate(el => parseFloat(getComputedStyle(el).fontSize));

// 음주는 달력 창을 여는 칩이라 '열림'이 없다 — 칸이 있는 종류만(근력 = 그날 내용 칸, 2026-12-28 HV11).
for (const name of ['식사', '걷기', '달리기', '근력 운동']) {
  test(`412 홈: ${name} 칩 누르면 열림 표시·aria-expanded, 다시 누르면 꺼짐`, async ({ page }) => {
    await boot(page);
    const c = chip(page, name);
    await expect(c).toHaveAttribute('aria-expanded', 'false');
    await expect(c).not.toHaveAttribute('data-open', 'true');
    await c.click();
    await expect(c).toHaveAttribute('aria-expanded', 'true');
    await expect(c).toHaveAttribute('data-open', 'true');
    // 열린 칩은 다른 칩과 모양이 다르다(글자 굵기 또는 아래 줄) — 같은 칩 줄에서 한 개만 열림.
    await expect(line(page).locator('[data-repeat-chip][data-open="true"]')).toHaveCount(1);
    const mark = await c.evaluate(el => { const s = getComputedStyle(el, '::before'); return { w: getComputedStyle(el).fontWeight, c: s.content, h: s.height }; });
    expect(mark.c, '아래 짧은 줄').not.toBe('none');
    await c.click();
    await expect(c).toHaveAttribute('aria-expanded', 'false');
    await expect(c).not.toHaveAttribute('data-open', 'true');
  });
}

test('412 홈: 칩 글자 13px, 열린 칸 안(입력·+ 항목·끼니 단추) 12px, 5개가 넘치면 칩 줄을 밀어 보고 마지막 칩이 잘려 보임', async ({ page }) => {
  await boot(page);
  expect(await fs(chip(page, '식사')), '칩 글자 13').toBe(13);
  const m = await page.evaluate(() => { const box = document.querySelector('[data-repeat-chips]'), cs = [...box.children], r = box.getBoundingClientRect(), last = cs[cs.length - 1].getBoundingClientRect(); return { n: cs.length, ys: new Set(cs.map(c => Math.round(c.getBoundingClientRect().top))).size, over: box.scrollWidth > box.clientWidth, lastLeftInside: last.left < r.right - 1, lastCut: last.right > r.right + 1, ox: getComputedStyle(box).overflowX }; });
  expect(m.n).toBe(5); expect(m.ys, '줄 하나(높이 그대로)').toBe(1);
  if (m.over) { expect(m.ox).toBe('auto'); expect(m.lastLeftInside, '마지막 칩이 일부는 보임').toBe(true); expect(m.lastCut, '마지막 칩이 잘려 밀 수 있음을 알림').toBe(true); }
  for (const name of ['식사', '걷기', '달리기', '근력 운동']) {
    await chip(page, name).click();
    const field = line(page).locator('[data-repeat-field]');
    await expect(field).toBeVisible(); await expect(field).not.toHaveAttribute('aria-busy');
    const sizes = await field.evaluate(box => [...box.querySelectorAll('button:not(.icon-btn), input, select')].filter(e => e.offsetParent && (e.textContent.trim() || e.tagName === 'INPUT')).map(e => parseFloat(getComputedStyle(e).fontSize)));
    expect(sizes.length).toBeGreaterThan(0);
    for (const sz of sizes) expect(sz, `${name} 열린 칸 안 글자 12`).toBe(12);
    await chip(page, name).click();
  }
});

test('412 홈: 식사 끼니 단추는 작은 글자 판(12px), 다른 화면 보기 탭은 13px 그대로', async ({ page }) => {
  await boot(page);
  await chip(page, '식사').click();
  const slot = line(page).locator('[data-meal-slot]').first();
  await expect(slot).toBeVisible();
  expect(await fs(slot)).toBe(12);
  expect(await slot.evaluate(el => el.closest('.ds-seg').classList.contains('ds-seg-meta'))).toBe(true);
  // 기본 보기 탭(작은 글자 판 아님)은 13px — 같은 쪽에 임시로 하나 달아 공용 규칙이 안 바뀐 것을 본다.
  const base = await page.evaluate(() => { const w = document.createElement('span'); w.className = 'ds-seg'; w.innerHTML = '<button type="button" class="ds-seg-btn">가</button>'; document.querySelector('#appView').appendChild(w); const v = parseFloat(getComputedStyle(w.firstChild).fontSize); w.remove(); return v; });
  expect(base).toBe(13);
});
