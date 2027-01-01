import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openHome } from './helpers/home-entry.mjs';
import { studyServer, fakeMic, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';
import { QUESTIONS, LESSONS } from '../../app/study/history-items.mjs';
import { QUESTIONS as NCS } from '../../app/study/ncs-items.mjs';
import { ITEMS } from '../../app/study/plant-items.mjs';

// STUDY-TAB(설계 docs/design/study-tab.md 2-6절): 생활 › 공부 › 오답 — 과목마다의 진도 줄에서 틀린 문제를 모아 보고 다시 푼다.
const SIZES = [['폰 344', 344, 860], ['폰 412', 412, 915], ['폴드 690', 690, 860], ['PC 1280', 1280, 900]], PHONE = [412, 915], SHOTS = process.env.STUDY_SHOTS;
const SET = JSON.parse(readFileSync(new URL('../../app/study/ncs-sets.json', import.meta.url), 'utf8')).find(x => x.id === 's09');
const st = page => page.locator('#studyView .st'), at = (page, name) => st(page).locator(`[data-st-${name}]`), rows = page => st(page).locator('[data-st-wrong]'), row = (page, key) => st(page).locator(`[data-st-wrong="${key}"]`), head = page => st(page).locator('.st-run-head');
const over = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const today = Math.round(Date.UTC(2027, 0, 4) / 864e5), q = n => QUESTIONS[n - 1], wrongAt = x => x[4] % 5; // 정답 바로 다음 보기(정답 번호는 1부터)
const no = (ago, w = 1, a) => ({ b: 0, d: today - ago + 1, w, ...(a != null && { a }) });
const state = (topic, box, more = {}) => ({ topic, item: 'state', body: { box, qs: {}, done: {}, ...more } });
/** 한국사 3(그중 하나는 단서 카드) · NCS 3(묶음 둘) · 식물 1이 오답, 맞힌 것 2. 모르는 번호 하나는 없는 셈. */
const ROWS = () => [
  state('history', { q1: no(1, 2, wrongAt(q(1))), q2: no(3), 'k2-0': no(4, 1, 1), q3: { b: 1, d: today + 2, w: 1, l: today - 5, a: wrongAt(q(3)) }, q4: { b: 2, d: today + 2, w: 0 }, q999: no(1) }),
  state('ncs', { q46: no(2, 1, -1), 's09-1': no(6), 's09-2': no(5) }),
  state('plant', { q18: no(0, 3), q1: { b: 3, d: today + 9, w: 2 } }),
];
async function open(page, [width, height], opts = {}, before) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = studyServer(page, { rows: ROWS(), ...opts }); await fakeMic(page);
  await openHome(page, { menuLayout: null, query: '?view=study&st=wrong', now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: async () => { await srv.install(); await before?.(srv); } });
  await expect(st(page).locator('[data-st-tab="wrong"]')).toHaveAttribute('aria-pressed', 'true'); return { ...srv, srv, errors };
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

for (const [label, ...size] of SIZES) test(`${label}: 모든 과목의 틀린 문제가 한 줄씩 모이고, 펼치면 내 답·정답·해설이 보인다`, async ({ page }) => {
  const { s, errors } = await open(page, size);
  await expect(rows(page)).toHaveCount(9); // 오답 7 + 접혀 있는 맞힌 것 2
  const seen = st(page).locator('.st-body > div > [data-st-wrong]'); expect(await seen.evaluateAll(a => a.map(x => x.dataset.stWrong))).toEqual(['plant/q18', 'history/q1', 'ncs/q46', 'history/q2', 'history/k2-0', 'ncs/s09-2', 'ncs/s09-1']);
  await expect(row(page, 'history/q1').locator('summary')).toContainText('한국사 · 2번 · 1/3'); await expect(row(page, 'history/q1').locator('summary')).toContainText(q(1)[1].slice(0, 20));
  await expect(row(page, 'plant/q18').locator('summary')).toContainText('식물 · 3번 · 1/4');
  for (const r of await seen.all()) { const b = await r.locator('summary').boundingBox(); expect(b.height).toBeLessThan(48); } // 한 줄
  const tabs = await st(page).locator('[data-st-tab]').evaluateAll(a => a.map(x => x.getBoundingClientRect().top)); expect(new Set(tabs.map(Math.round)).size).toBe(1);
  expect(await st(page).locator('.st-top .ds-seg').evaluate(x => x.scrollWidth - x.clientWidth)).toBeLessThanOrEqual(1); expect(await over(page)).toBeLessThanOrEqual(1);
  await shot(page, `wrong-list-${size[0]}`);
  const one = row(page, 'history/q1'); await one.locator('summary').click();
  await expect(one.locator('.st-src')).toBeVisible(); await expect(one.locator('[data-st-said]')).toHaveText(`내 답: ${q(1)[3][wrongAt(q(1))]}`); await expect(one.locator('.st-why')).toContainText(`정답: ${q(1)[3][q(1)[4] - 1]}`); await expect(one.locator('.st-why')).toContainText(q(1)[5]);
  await shot(page, `wrong-open-${size[0]}`);
  // 고른 답이 기록에 없으면 내 답 줄이 없다.
  await row(page, 'history/q2').locator('summary').click(); await expect(row(page, 'history/q2').locator('.st-why')).toBeVisible(); await expect(row(page, 'history/q2').locator('[data-st-said]')).toHaveCount(0);
  await row(page, 'ncs/q46').locator('summary').click(); await expect(row(page, 'ncs/q46').locator('[data-st-said]')).toHaveText('내 답: 모르겠어요');
  await row(page, 'history/k2-0').locator('summary').click(); await expect(row(page, 'history/k2-0').locator('[data-st-said]')).toHaveText(`내 답: ${LESSONS[2].k[1][1]}`);
  expect(await over(page)).toBeLessThanOrEqual(1); expect(s.writes).toEqual([]); expect(errors).toEqual([]);
});

test('과목으로 거르고, 맞힌 것은 아래에 접혀 있다', async ({ page }) => {
  await open(page, PHONE); await expect(at(page, 'only')).toHaveText(['전체 7', '한국사 3', 'NCS 3', '식물 1']);
  const right = at(page, 'right'); await expect(right.locator('summary').first()).toHaveText('맞힌 것 2'); await expect(row(page, 'history/q3')).toBeHidden();
  await st(page).locator('[data-st-only="ncs"]').click(); await expect(st(page).locator('[data-st-only="ncs"]')).toHaveAttribute('aria-pressed', 'true'); await expect(st(page).locator('[data-st-only="ncs"]')).toBeFocused();
  await expect(rows(page)).toHaveCount(3); await expect(right).toHaveCount(0);
  await st(page).locator('[data-st-only="history"]').click(); await expect(rows(page)).toHaveCount(4); await right.locator('summary').first().click();
  await expect(row(page, 'history/q3').locator('summary')).toContainText('한국사 · 1번 · 12/30');
  await st(page).locator('[data-st-only=""]').click(); await expect(row(page, 'plant/q1').locator('summary')).toContainText('식물 · 2번'); await expect(row(page, 'plant/q1').locator('summary')).not.toContainText('/'); // 틀린 날을 모르는 옛 기록
});

test('원래 문제: 지문·보기까지 모두 보이고, 뒤로가기 한 번이 보던 줄이다', async ({ page }) => {
  const { s, errors } = await open(page, PHONE); const one = row(page, 'ncs/s09-2'); await one.locator('summary').click(); await expect(one.locator('.st-src')).toHaveCount(0); await one.locator('[data-st-whole]').click();
  await expect(st(page).locator('.st-src p')).toHaveText(SET.passage); await expect(st(page).locator('.st-opt')).toHaveText(SET.questions[1].o); await expect(st(page).locator('.st-opt.is-right')).toHaveText(SET.questions[1].o[SET.questions[1].a - 1]);
  await expect(st(page).locator('[data-st-tab]').first()).toBeHidden(); await page.goBack();
  await expect(one.locator('.st-why')).toBeVisible(); await expect(one.locator('[data-st-whole]')).toBeFocused(); await expect(one).toBeInViewport(); expect(new URL(page.url()).searchParams.get('st')).toBe('wrong'); expect(s.writes).toEqual([]); expect(errors).toEqual([]);
});

test('다시 풀기: 오래된 것부터 과목의 푸는 화면으로 나오고, 맞히면 오답에서 빠져 맞힌 것으로, 틀리면 남는다', async ({ page }) => {
  const { row: saved, errors } = await open(page, PHONE); await st(page).locator('[data-st-only="ncs"]').click(); await at(page, 'go').click();
  const opts = st(page).locator('.st-opt'), next = at(page, 'next');
  await expect(head(page)).toContainText('NCS · 다시 풀기 1/3'); await expect(st(page).locator('.st-q')).toHaveText(SET.questions[0].q); await expect(at(page, 'time')).toBeVisible(); await opts.nth(SET.questions[0].a - 1).click(); await next.click();
  await expect(st(page).locator('.st-q')).toHaveText(SET.questions[1].q); const miss = SET.questions[1].a % 5; await opts.nth(miss).click(); await next.click();
  await expect(st(page).locator('.st-q')).toHaveText(NCS[45][2]); await opts.nth(NCS[45][4] - 1).click(); await next.click();
  await expect(st(page)).toContainText('3개 가운데 2개를 맞혔어요.'); await next.click();
  await expect(at(page, 'only')).toHaveText(['전체 5', '한국사 3', 'NCS 1', '식물 1']); await expect(st(page).locator('[data-st-only="ncs"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(row(page, 'ncs/s09-2').locator('summary')).toContainText('NCS · 2번 · 1/4'); await row(page, 'ncs/s09-2').locator('summary').click(); await expect(row(page, 'ncs/s09-2').locator('[data-st-said]')).toHaveText(`내 답: ${SET.questions[1].o[miss]}`);
  await expect(at(page, 'right').locator('summary').first()).toHaveText('맞힌 것 2');
  await expect.poll(() => saved('ncs', 'state').body.box['s09-1']).toEqual({ b: 1, d: today + 3, w: 1, l: today - 6 }); expect(saved('ncs', 'state').body.box['s09-2']).toEqual({ b: 0, d: today + 1, w: 2, a: miss }); expect(errors).toEqual([]);
});

test('도중에 나가도 푼 것은 남고, 과목에서 푼 것이 오답에 바로 있다', async ({ page }) => {
  const { row: saved, errors } = await open(page, PHONE, { rows: [state('plant', { q18: no(3) })] });
  await expect(at(page, 'only')).toHaveText(['식물 1']); await at(page, 'go').click(); await st(page).locator('.st-opt').filter({ hasText: new RegExp(`^${ITEMS.find(x => x[0] === 18)[2]}$`) }).click(); await page.goBack();
  await expect(st(page).locator('[data-wait-empty]')).toHaveText('틀린 문제가 없어요'); await expect(at(page, 'go')).toHaveCount(0); await expect(at(page, 'right')).toBeVisible();
  await st(page).locator('[data-st-tab="plant"]').click(); await at(page, 'go').click(); const name = await st(page).locator('.st-face').textContent(), item = ITEMS.find(x => x[1] === name);
  await st(page).locator('.st-opt').filter({ hasNotText: item[2] }).first().click(); await page.goBack(); await st(page).locator('[data-st-tab="wrong"]').click();
  await expect(row(page, `plant/q${item[0]}`).locator('summary')).toContainText('식물 · 1번 · 1/4'); await expect.poll(() => saved('plant', 'state').body.box[`q${item[0]}`].b).toBe(0); expect(errors).toEqual([]);
});

test('틀린 것이 없으면 한 줄만, 과목의 문제 자료는 받지 않는다', async ({ page }) => {
  const got = []; page.on('request', r => { if (/study\/(history|ncs|plant)[a-z-]*\.(m?js|json)/.test(r.url())) got.push(r.url()); });
  await open(page, PHONE, { rows: [] }); await expect(st(page).locator('[data-wait-empty]')).toHaveText('틀린 문제가 없어요'); await expect(at(page, 'only')).toHaveCount(0); expect(got).toEqual([]);
});

test('읽지 못하면 없다고 하지 않고 알리며, [다시]로 읽는다', async ({ page }) => {
  let bad = true;
  await open(page, PHONE, {}, () => page.route(u => u.pathname === '/rest/v1/app_study' && u.searchParams.get('topic') === 'eq.ncs', route => (bad ? route.fulfill({ status: 403, contentType: 'application/json', body: '{"message":"fake failure"}' }) : route.fallback())));
  const fail = st(page).locator('[data-wait-fail]'); await expect(fail).toContainText('불러오지 못했어요'); await expect(rows(page)).toHaveCount(0); await expect(st(page)).not.toContainText('틀린 문제가 없어요');
  bad = false; await fail.getByRole('button', { name: '다시' }).click(); await expect(at(page, 'only').first()).toHaveText('전체 7');
});

test('틀린 것이 200개여도 한 번에 그려지고 넘치지 않는다', async ({ page }) => {
  const box = Object.fromEntries(QUESTIONS.map(x => [`q${x[0]}`, no(x[0] % 30)])), ncs = Object.fromEntries(NCS.slice(0, 60).map(x => [`q${x[0]}`, no(x[0] % 30)]));
  await open(page, PHONE, { rows: [state('history', box), state('ncs', ncs)] }); await expect(rows(page)).toHaveCount(210); expect(await over(page)).toBeLessThanOrEqual(1);
});
