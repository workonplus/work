import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { studyServer, fakeMic, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';
import { ITEMS } from '../../app/study/plant-items.mjs';

// STUDY-TAB(설계 docs/design/study-tab.md 2-3절): 생활 › 공부 › 식물보호 — 병 이름 보고 병원체 맞히기 퀴즈, 카드 넘기기, 복습, 나가기.
const SIZES = [['폰 344', 344, 860], ['폰 412', 412, 915], ['폴드 690', 690, 860], ['PC 1280', 1280, 900]], PHONE = [412, 915];
const st = page => page.locator('#studyView .st'), at = (page, name) => st(page).locator(`[data-st-${name}]`), face = page => st(page).locator('.st-face');
const over = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const today = Math.round(Date.UTC(2027, 0, 4) / 864e5), of = name => ITEMS.find(x => x[1] === name);
async function open(page, [width, height], opts = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = studyServer(page, opts); await fakeMic(page);
  await openHome(page, { menuLayout: null, query: '?view=study&st=plant', now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: srv.install });
  await expect(at(page, 'go')).toBeVisible(); return { ...srv, errors };
}
/** 보이는 병의 답(또는 틀린 답)을 누른다. */
async function answer(page, right = true) {
  const q = of(await face(page).textContent()), opts = st(page).locator('.st-opt'); await expect(opts).toHaveCount(6);
  if (right) await opts.filter({ hasText: new RegExp(`^${q[2]}$`) }).click(); else await opts.filter({ hasNotText: q[2] }).first().click();
  return q;
}

for (const [label, ...size] of SIZES) test(`${label}: 퀴즈 10문제를 끝까지 풀고 진도가 서버에 남는다`, async ({ page }) => {
  const { row, s, errors } = await open(page, size);
  await expect(st(page).locator('[data-st-tab="plant"]')).toHaveAttribute('aria-pressed', 'true'); await expect(st(page)).toContainText('대오뽕'); await expect(st(page)).toContainText('벼바 · 뽕파 · 복곰'); expect(await over(page)).toBeLessThanOrEqual(1);
  await at(page, 'go').click(); const seen = new Set(); let missed;
  for (let i = 0; i < 10; i++) {
    await expect(st(page).locator('.st-run-head')).toContainText(`퀴즈 ${i + 1}/10`); const q = await answer(page, i !== 1); seen.add(q[0]); if (i === 1) missed = q;
    await expect(st(page).locator('.st-why')).toContainText(q[3]); await expect(st(page).locator('.st-why b')).toHaveText(i === 1 ? `정답: ${q[2]}` : '맞았어요'); expect(await over(page)).toBeLessThanOrEqual(1);
    await at(page, 'next').click();
  }
  expect(seen.size).toBe(10); await expect(st(page)).toContainText('10개 가운데 9개를 맞혔어요'); await at(page, 'next').click();
  await expect(st(page)).toContainText('44개 가운데 9개를 알아요');
  await expect.poll(() => Object.keys(row('plant', 'state')?.body.box || {}).length).toBe(10); expect(row('plant', 'state').body.box[`q${missed[0]}`]).toEqual({ b: 0, d: today + 1, w: 1, a: expect.any(Number) });
  for (const w of s.writes) expect(w.topic).toBe('plant'); expect(errors).toEqual([]);
});

for (const [label, ...size] of SIZES) test(`${label}: 카드는 뒤집기 전에 답이 보이지 않고, 헷갈린 것만 다시 넘긴다`, async ({ page }) => {
  const { row, errors } = await open(page, size); await at(page, 'cards').click(); const miss = [];
  for (let i = 0; i < 10; i++) {
    const flip = at(page, 'flip'), q = of(await face(page).textContent()); await expect(flip).not.toContainText(q[3]); await expect(at(page, 'no')).toHaveCount(0);
    const a = await flip.boundingBox(); await flip.click(); await expect(face(page)).toHaveText(q[2]); await expect(st(page).locator('.st-flip')).toContainText(q[3]);
    const b = await st(page).locator('.st-flip').boundingBox(); expect(Math.abs(a.y - b.y)).toBeLessThan(1); expect(Math.abs(a.width - b.width)).toBeLessThan(1); expect(await over(page)).toBeLessThanOrEqual(1);
    if (i < 2) { miss.push(q); await at(page, 'no').click(); } else await at(page, 'next').click();
  }
  await expect(st(page)).toContainText('10장 가운데 8장을 알고 있었어요'); for (const q of miss) await expect(st(page)).toContainText(`${q[1]} → ${q[2]}`);
  await at(page, 'again').click(); await expect(st(page).locator('.st-run-head')).toContainText('카드 1/2');
  await page.goBack(); await expect(at(page, 'go')).toBeVisible(); // 뒤로가기 한 겹 = 나가기
  await expect.poll(() => row('plant', 'state')?.body.box[`q${miss[0][0]}`]?.b).toBe(0); expect(errors).toEqual([]);
});

test('오늘 복습할 것부터 나오고, 모르는 문항 번호는 무시하며, 함정만 따로 푼다', async ({ page }) => {
  const box = { q18: { b: 0, d: today, w: 2 }, q40: { b: 0, d: today, w: 1 }, q999: { b: 0, d: today, w: 1 } };
  await open(page, PHONE, { rows: [{ topic: 'plant', item: 'state', body: { box } }] }); await expect(st(page)).toContainText('오늘 복습할 것 2개부터');
  await at(page, 'cards').click(); const names = [];
  for (let i = 0; i < 10; i++) { names.push(await face(page).textContent()); await at(page, 'flip').click(); await at(page, 'next').click(); }
  expect(names).toEqual(expect.arrayContaining(['뽕나무 오갈병', '복숭아 잎오갈병'])); await at(page, 'next').click();
  const traps = ITEMS.filter(x => x[4]); await expect(at(page, 'traps')).toHaveText(`함정만 ${traps.length}문제`); await at(page, 'traps').click();
  await expect(st(page).locator('.st-run-head')).toContainText(`함정 1/${traps.length}`); expect(traps.map(x => x[1])).toContain(await face(page).textContent());
});

test('묻기는 과목·병·정답을 함께 보낸다', async ({ page }) => {
  const { s } = await open(page, PHONE); await at(page, 'go').click(); const q = await answer(page, false);
  await st(page).getByRole('button', { name: '더 쉽게 설명' }).click(); await expect(st(page).locator('.st-answer')).toHaveText('쉽게 말하면 이런 뜻이에요.');
  expect(s.asks[0].about).toContain('식물보호산업기사'); expect(s.asks[0].about).toContain(`${q[1]}\n정답: ${q[2]}`);
});
