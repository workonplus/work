import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { studyServer, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';

// STUDY-TAB(설계 docs/design/study-tab.md 2-2절): 공부 › NCS 실전 묶음 — 지문·표 하나에 문제 2~3개, 문제를 넘겨도 지문 그대로, 묶음 목표 시간, 이어 하기, 복습·모의에 지문과 함께.
// 시계는 가짜(고정 시각)라 시간이 흐른 것은 later()로만 만든다.
const SETS = JSON.parse(readFileSync(new URL('../../app/study/ncs-sets.json', import.meta.url), 'utf8'));
const SIZES = [['폰 344', 344, 860], ['폰 412', 412, 915], ['폴드 690', 690, 860], ['PC 1280', 1280, 900]], PHONE = [412, 915];
const st = page => page.locator('#studyView .st'), go = page => st(page).locator('[data-st-go]'), next = page => st(page).locator('[data-st-next]'), title = page => st(page).locator('.st-title');
const sets = (page, area) => st(page).locator(`[data-st-sets="${area}"]`), src = page => st(page).locator('.st-set-src'), stem = page => st(page).locator('.st-set-q .st-q'), opts = page => st(page).locator('.st-opt'), head = page => st(page).locator('.st-run-head');
const over = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const later = (page, sec) => page.clock.setFixedTime(new Date(Date.parse(STUDY_NOW) + sec * 1000));
const today = Math.round(Date.UTC(2027, 0, 4) / 864e5), S = Object.fromEntries(SETS.map(s => [s.id, s])), state = body => [{ topic: 'ncs', item: 'state', body }];
async function open(page, [width, height], opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [], loaded = []; page.on('pageerror', e => errors.push(e.message)); page.on('request', r => loaded.push(new URL(r.url()).pathname));
  const srv = studyServer(page, opts);
  await openHome(page, { menuLayout: null, query: '?view=study&st=ncs', now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: srv.install });
  await expect(st(page).locator('[data-st-sets]')).toHaveCount(3); return { ...srv, errors, sheets: () => loaded.filter(p => p.endsWith('/study/ncs-sets.json')).length };
}
// 지금 보이는 묶음 문제가 자료의 id-n번 문제이고 지문이 함께 보이는지 본 뒤 답을 누른다.
async function answer(page, id, n, right = true) {
  const q = S[id].questions[n - 1]; await expect(st(page).locator('.st-set')).toHaveAttribute('data-set', id); await expect(stem(page)).toHaveText(q.q, { useInnerText: false });
  await expect(src(page).locator('.st-src p')).toHaveText(S[id].passage); await expect(src(page).locator('table')).toHaveCount(S[id].tables.length); await expect(opts(page)).toHaveText(q.o);
  await opts(page).nth(right ? q.a - 1 : q.a % 5).click(); await expect(st(page).locator('.st-why')).toContainText(q.w); return q;
}
const box = loc => loc.evaluate(e => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; });

for (const [label, ...size] of SIZES) test(`${label}: 묶음 하나를 끝까지 — 넓으면 두 칸·폰은 위아래, 지문은 그대로, 묶음 시간, 넘침 없음`, async ({ page }) => {
  const { row, errors, sheets } = await open(page, size), wide = size[0] >= 600;
  await expect(st(page).locator('[data-st-sets]')).toHaveText(['의사소통 8', '수리 6', '문제해결 6']); expect(await over(page)).toBeLessThanOrEqual(1); expect(sheets()).toBe(0); // 묶음 자료는 처음 풀 때만 받는다
  await sets(page, '의사소통').click(); await expect(head(page)).toContainText('의사소통 실전 묶음 · 문제 1/3'); expect(sheets()).toBe(1);
  await expect(st(page).locator('[data-st-time]')).toHaveText('걸린 시간 0:00 · 묶음 목표 4:10');
  const a = await box(src(page)), b = await box(st(page).locator('.st-set-q'));
  if (wide) { expect(b.x).toBeGreaterThanOrEqual(a.r); expect(Math.abs(a.y - b.y)).toBeLessThan(2); expect(Math.abs(a.w - b.w)).toBeLessThan(2); await expect(src(page).locator('[data-st-fold]')).toBeHidden(); }
  else { expect(b.y).toBeGreaterThanOrEqual(a.b); await expect(src(page).locator('[data-st-fold]')).toHaveText('지문 접기'); }
  await page.evaluate(() => { window.__src = document.querySelector('.st-set-src'); }); // 문제를 넘겨도 같은 칸이어야 한다
  await later(page, 70); await answer(page, 's01', 1); expect(await over(page)).toBeLessThanOrEqual(1); await later(page, 100); await next(page).click();
  await expect(head(page)).toContainText('문제 2/3'); await expect(st(page).locator('[data-st-time] b')).toHaveText('1:10'); // 해설 읽은 시간은 빼고 이어 센다
  await later(page, 300); await expect(st(page).locator('[data-st-time] b')).toHaveText('4:30'); await expect(st(page).locator('[data-st-time] b')).toHaveClass(/is-warn/);
  await answer(page, 's01', 2, false); expect(await over(page)).toBeLessThanOrEqual(1); await next(page).click(); await expect(stem(page)).toBeInViewport(); await answer(page, 's01', 3);
  expect(await page.evaluate(() => window.__src === document.querySelector('.st-set-src'))).toBe(true); await next(page).click();
  await expect(title(page)).toHaveText('의사소통 실전 묶음 끝'); await expect(st(page)).toContainText('3문제 가운데 2개를 맞혔고 4:30 걸렸어요. 묶음 목표는 4:10이에요. 틀린 1개는 내일 복습에');
  await expect.poll(() => row('ncs', 'state')?.body.qs).toEqual({ 's01-1': [1, 1], 's01-2': [0, 1], 's01-3': [1, 1] }); expect(row('ncs', 'state').body.box['s01-2']).toEqual({ b: 0, d: today + 1, w: 1, a: expect.any(Number) }); expect(row('ncs', 'state').body.sets).toEqual({});
  await next(page).click(); await expect(st(page)).toContainText('20개 중 1개 풀었어요'); await sets(page, '의사소통').click(); await expect(st(page).locator('.st-set')).toHaveAttribute('data-set', 's02'); expect(errors).toEqual([]);
});

for (const [label, ...size] of SIZES.slice(2)) test(`${label}: 긴 지문은 그 칸만 스크롤하고, 문제를 넘겨도 읽던 자리가 그대로`, async ({ page }) => {
  await open(page, [size[0], size[0] > 760 ? 480 : 620]); await sets(page, '의사소통').click(); await expect(stem(page)).toBeVisible();
  const top = () => src(page).evaluate(e => e.scrollTop), max = await src(page).evaluate(e => e.scrollHeight - e.clientHeight); expect(max).toBeGreaterThan(60);
  // 칸 아래 끝이 처음부터, 그리고 화면을 끝까지 내려도 아래 메뉴에 가리지 않는다
  const clear = () => page.evaluate(() => { const e = document.querySelector('.st-set-src'), r = e.getBoundingClientRect(); return r.bottom <= innerHeight && e.contains(document.elementFromPoint(r.left + 20, r.bottom - 6)); }); expect(await clear()).toBe(true);
  await src(page).evaluate(e => { e.scrollTop = 57; }); await answer(page, 's01', 1, false); expect(await top()).toBe(57); await next(page).click(); await expect(head(page)).toContainText('문제 2/3'); expect(await top()).toBe(57);
  await answer(page, 's01', 2, false); await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); expect(await clear()).toBe(true); expect(await top()).toBe(57);
  await next(page).click(); await expect(head(page)).toContainText('문제 3/3'); expect(await top()).toBe(57); await expect(stem(page)).toBeInViewport({ ratio: 1 });
  // 끝까지 내려 두었어도 새 문제에서는 머리 줄(차례·나가기)과 시간 줄이 보인다
  for (const line of [head(page).locator('.st-dim'), st(page).locator('[data-st-quit]'), st(page).locator('[data-st-time]')]) { await expect(line).toBeInViewport({ ratio: .9 }); expect(await line.evaluate(e => { const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 8, r.top + r.height / 2); return e.contains(hit); })).toBe(true); }
});

test('폰: 지문을 접으면 다음 문제에서도 접힌 채, 펼치면 다시 보이고, 화면은 처음으로 튀지 않는다', async ({ page }) => {
  await open(page, PHONE); await sets(page, '수리').click(); const fold = src(page).locator('[data-st-fold]'), text = src(page).locator('.st-set-body');
  await expect(fold).toHaveText('자료 접기'); await expect(fold).toHaveAttribute('aria-expanded', 'true');
  await answer(page, 's09', 1); await next(page).click(); await expect(head(page)).toContainText('문제 2/3'); await expect(stem(page)).toBeInViewport({ ratio: 1 }); await expect(text).toBeVisible();
  await fold.click(); await expect(fold).toHaveText('자료 펼치기'); await expect(fold).toHaveAttribute('aria-expanded', 'false'); await expect(text).toBeHidden();
  const q = S.s09.questions[1]; await opts(page).nth(q.a - 1).click(); await next(page).click(); await expect(head(page)).toContainText('문제 3/3'); await expect(text).toBeHidden(); await expect(stem(page)).toBeInViewport({ ratio: 1 });
  // ㄱㄴㄷ은 저마다 새 줄
  const lines = await stem(page).evaluate(e => { const t = e.firstChild, y = c => { const r = document.createRange(), i = t.data.indexOf(c); r.setStart(t, i); r.setEnd(t, i + 1); const b = r.getBoundingClientRect(); return [Math.round(b.left - e.getBoundingClientRect().left), b.top]; }; return ['ㄱ.', 'ㄴ.', 'ㄷ.'].map(y); });
  expect(lines.map(x => x[0])).toEqual([lines[0][0], lines[0][0], lines[0][0]]); expect(lines[0][0]).toBeLessThan(3); expect(lines[1][1]).toBeGreaterThan(lines[0][1]); expect(lines[2][1]).toBeGreaterThan(lines[1][1]);
  await fold.click(); await expect(text).toBeVisible();
  // 접은 채 폴드를 펼치면 옆 칸에 늘 보인다
  await fold.click(); await page.setViewportSize({ width: 690, height: 860 }); await expect(text).toBeVisible();
});

test('이어 하기: 나가거나 새로 고쳐도 그 묶음의 멈춘 문제부터, 걸린 시간도 이어진다', async ({ page }) => {
  const { row, errors } = await open(page, PHONE); await sets(page, '의사소통').click(); await expect(stem(page)).toBeVisible(); await later(page, 40); // 문제가 열린 뒤에 시간이 흐른다
  await answer(page, 's01', 1); await next(page).click(); await expect(head(page)).toContainText('문제 2/3');
  await page.goBack(); await expect(sets(page, '의사소통')).toHaveText('의사소통 8 · 이어서'); await expect(sets(page, '수리')).toHaveText('수리 6');
  await expect.poll(() => row('ncs', 'state')?.body.sets).toEqual({ 의사소통: { id: 's01', n: 1, ok: 1, sec: 40 } });
  await sets(page, '수리').click(); await expect(st(page).locator('.st-set')).toHaveAttribute('data-set', 's09'); await st(page).locator('[data-st-quit]').click(); // 다른 영역을 열어도 남는다
  await page.reload(); await expect(sets(page, '의사소통')).toHaveText('의사소통 8 · 이어서', { timeout: 10000 }); await sets(page, '의사소통').click();
  await expect(head(page)).toContainText('문제 2/3'); await expect(st(page).locator('[data-st-time] b')).toHaveText('0:40'); await answer(page, 's01', 2); await next(page).click(); await answer(page, 's01', 3); await next(page).click();
  await expect(st(page)).toContainText('3문제 가운데 3개를 맞혔고 0:40'); await next(page).click(); await expect(sets(page, '의사소통')).toHaveText('의사소통 8'); expect(errors).toEqual([]);
});

test('복습: 틀린 묶음 문제가 지문과 함께 나오고, 같은 지문은 붙어 나온다. 멈췄다 이어 해도 같다', async ({ page }) => {
  const due = w => ({ b: 0, d: today, w }), { row, errors } = await open(page, PHONE, { rows: state({ box: { 's10-3': due(3), 'q41': due(2), 's10-1': due(1) }, qs: {}, done: {} }) });
  await expect(st(page)).toContainText('복습 3개 → 푸는 법'); await go(page).click(); await expect(head(page)).toContainText('복습 1/3'); await expect(st(page).locator('[data-st-time]')).toContainText('목표 1:30');
  await answer(page, 's10', 1); await next(page).click(); await expect(head(page)).toContainText('복습 2/3'); await page.goBack();
  await expect(go(page)).toHaveText('이어서 하기'); await expect.poll(() => row('ncs', 'state')?.body.cur?.n).toBe(1); await page.reload(); await expect(go(page)).toHaveText('이어서 하기', { timeout: 10000 }); await go(page).click();
  await answer(page, 's10', 3, false); await next(page).click(); await expect(head(page)).toContainText('복습 3/3'); await expect(st(page).locator('.st-set')).toHaveCount(0); await expect(opts(page)).toHaveCount(5); await opts(page).first().click(); await next(page).click();
  await expect(title(page)).toHaveText('중심 내용'); await expect.poll(() => row('ncs', 'state').body.box['s10-3']).toEqual({ b: 0, d: today + 1, w: 4, a: expect.any(Number) }); expect(row('ncs', 'state').body.box['s10-1']).toEqual({ b: 1, d: today + 3, w: 1, l: today - 1 }); expect(errors).toEqual([]);
});

// 모의를 끝까지 훑으며 묶음이 붙어 나오는지, 지문이 그대로인지 브라우저 안에서 본다. 답은 모두 맞는 것을 누르되 묶음의 첫 문제만 틀린다.
const walk = (page, count) => page.evaluate(async ([count, SETS]) => {
  const { QUESTIONS } = await import(new URL('./study/ncs-items.mjs', location.href)), root = document.querySelector('#studyView .st'), text = sel => [...root.querySelectorAll(sel)].map(x => x.textContent).join('|'), out = []; let pane = null, last = '';
  for (let i = 0; i < count; i++) {
    if (!text('.st-run-head').includes(`모의 ${i + 1}/${count}`)) throw new Error(`${i + 1}번이 아님`);
    const set = root.querySelector('.st-set'), id = set?.dataset.set || '', s = SETS.find(x => x.id === id), k = s ? s.questions.findIndex(q => q.q === text('.st-q')) : -1;
    if (s && id === last && pane !== root.querySelector('.st-set-src')) throw new Error(`${id} 지문 칸이 새로 그려짐`); pane = root.querySelector('.st-set-src'); last = id;
    const a = s ? s.questions[k].a : QUESTIONS.find(q => q[1] === text('.st-src') && q[2] === text('.st-q') && q[3].join('|') === text('.st-opt'))[4]; out.push(s ? `${id}-${k + 1}` : 'q');
    root.querySelectorAll('.st-opt')[k === 0 ? a % 5 : a - 1].click(); if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) throw new Error(`${i + 1}번 넘침`);
    if (i < count - 1) root.querySelector('[data-st-next]').click();
  }
  return out;
}, [count, SETS]);
for (const [k, count, min, packs, width] of [[3, 30, 30, [2, 1, 1], 344], [10, 40, 45, [1, 1, 1], 1280]]) test(`모의 ${count}문제(폭 ${width}): 묶음이 붙어 나오고 틀린 묶음 문제에는 지문이 함께 보인다`, async ({ page }) => {
  const { row, errors } = await open(page, [width, 860]); await st(page).locator(`[data-st-mock="${k}"]`).click(); await expect(st(page)).toContainText(`남은 시간 ${min}:00`);
  const ids = await walk(page, count), used = [...new Set(ids.filter(x => x !== 'q').map(x => x.slice(0, 3)))];
  expect(['의사소통', '수리', '문제해결'].map(a => used.filter(id => S[id].area === a).length)).toEqual(packs);
  for (const id of used) { const from = ids.indexOf(`${id}-1`); expect(ids.slice(from, from + S[id].questions.length)).toEqual(S[id].questions.map((_, i) => `${id}-${i + 1}`)); }
  // 앞 문제로 돌아가면 고른 답이 그대로
  await st(page).getByRole('button', { name: '앞 문제' }).click(); await expect(st(page).locator('.st-opt.is-on')).toHaveCount(1); await next(page).click();
  await expect(next(page)).toHaveText('채점하기'); await next(page).click(); await expect(title(page)).toHaveText(`${Math.round((count - used.length) / count * 100)}점`);
  const wrong = st(page).locator('details'); await expect(wrong).toHaveCount(used.length); await wrong.first().locator('summary').click(); await expect(wrong.first().locator('.st-src p')).toHaveText(S[used[0]].passage); await expect(wrong.first()).toContainText('정답:'); expect(await over(page)).toBeLessThanOrEqual(1);
  await expect.poll(() => row('ncs', 'state')?.body.mocks?.length).toBe(1); for (const id of used) expect(row('ncs', 'state').body.box[`${id}-1`]).toEqual({ b: 0, d: today + 1, w: 1, a: expect.any(Number) }); expect(errors).toEqual([]);
});

const SHEET = u => u.pathname.endsWith('/study/ncs-sets.json'), notice = page => page.locator('.kptu-notice:visible');
test('묶음 자료를 받는 동안 맨 위 막대가 돌고, 그 사이 다른 것을 누르면 그것만 열린다', async ({ page }) => {
  const { errors } = await open(page, PHONE), bar = page.locator('.top-wait'); await expect(bar).toHaveCount(0); let hold = null; await page.route(SHEET, route => { hold = route; });
  await sets(page, '의사소통').click(); await expect.poll(() => !!hold).toBe(true); await expect(bar).toHaveCount(1); await expect(go(page)).toBeVisible();
  await st(page).locator('[data-st-area="정보"]').click(); await expect(head(page)).toContainText('정보 1/8'); await expect(bar).toHaveCount(0);
  const late = page.waitForEvent('requestfinished', r => SHEET(new URL(r.url()))); await hold.continue(); await late; await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))); // 늦게 온 뒤에도
  await expect(head(page)).toContainText('정보 1/8'); await expect(st(page).locator('.st-set')).toHaveCount(0); await expect(notice(page)).toHaveCount(0); expect(errors).toEqual([]);
});

// 묶음 문제를 쓰는 네 길 모두: 못 받으면 알리고 그 자리, 다시 누르면 화면을 새로 열지 않고 새로 받아 시작한다(진도는 그대로).
const DUE = { 's10-3': { b: 0, d: today, w: 1 } }, CUR = { i: 0, s: 0, n: 0, ok: 0, all: 0, sec: 0, rev: ['s10-3'], qs: ['q1', 'q2'] };
const FAILS = [['끊김', r => r.abort()], ['서버 오류', r => r.fulfill({ status: 503, body: '' })], ['덜 온 자료', r => r.fulfill({ json: SETS.slice(0, 3) })]];
const WAYS = [['실전 묶음', {}, page => sets(page, '의사소통'), '문제 1/3'], ['모의', {}, page => st(page).locator('[data-st-mock="3"]'), '모의 1/30'], ['복습만', { box: DUE }, page => st(page).getByRole('button', { name: '복습만 1개' }), '복습 1/1'], ['오늘 공부', { box: DUE }, go, '복습 1/1'], ['이어서 하기', { box: DUE, cur: CUR }, go, '복습 1/1']];
for (const [way, body, press, text] of WAYS) test(`${way}: 묶음 자료를 못 받으면 알리고, 다시 누르면 새로 받아 열린다`, async ({ page }) => {
  const { s, errors, sheets } = await open(page, PHONE, { rows: state({ qs: {}, done: {}, ...body }) }); let n = 0; await page.evaluate(() => { window.__same = true; });
  for (const [how, fail] of FAILS) {
    await page.route(SHEET, fail); await press(page).click(); await expect.poll(sheets, how).toBe(++n);
    await expect(notice(page).last()).toContainText('문제를 불러오지 못했어요'); await expect(page.locator('.top-wait')).toHaveCount(0); await expect(go(page)).toBeVisible(); await expect(head(page)).toHaveCount(0); await page.unroute(SHEET);
  }
  expect(s.writes).toEqual([]); await press(page).click(); await expect(head(page)).toContainText(text); expect(sheets()).toBe(n + 1); expect(await page.evaluate(() => window.__same)).toBe(true); expect(errors).toEqual([]);
});

for (const [label, ...size] of SIZES) test(`${label}: 묶음 스무 개의 지문·표·물음·보기가 모두 칸 안에 들어온다`, async ({ page }) => {
  await open(page, size); await sets(page, '의사소통').click(); await expect(stem(page)).toBeVisible();
  const bad = await page.evaluate(async SETS => {
    const { grid, el, button } = await import(new URL('./study/dom.js', location.href));
    const left = document.querySelector('.st-set-body'), right = document.querySelector('.st-set-q'), out = [];
    for (const s of SETS) for (const [i, q] of s.questions.entries()) {
      left.replaceChildren(el('div', { class: 'st-src' }, s.passage.map(x => el('p', { textContent: x }))), ...s.tables.map(t => grid({ n: t.cap, h: t.h, r: t.r })));
      right.replaceChildren(el('p', { class: 'st-q', textContent: q.q }), ...q.o.map(t => button(t, 'st-opt', null)));
      for (const b of [...left.children, ...right.children, left, right]) if (b.scrollWidth > b.clientWidth + 1) out.push(`${s.id}-${i + 1} ${b.className} ${b.scrollWidth}>${b.clientWidth}`);
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) out.push(`${s.id} 화면`);
    }
    return out;
  }, SETS);
  expect(bad).toEqual([]);
});
