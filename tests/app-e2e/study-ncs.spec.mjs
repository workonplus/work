import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { studyServer, fakeMic, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';
import { QUESTIONS } from '../../app/study/ncs-items.mjs';

// STUDY-TAB(설계 docs/design/study-tab.md 2-1절): 생활 › 공부 › NCS — 하루치(복습 → 푸는 법 → 문제), 걸린 시간, 이어 하기, 영역별 풀기, 모의 둘, 모의 나가기 묻기(한국사와 같은 길).
// 시계는 가짜(고정 시각)라 시간이 흐른 것은 later()로만 만든다. 정답은 자료 파일에서 찾아 누른다.
const SETS = JSON.parse(readFileSync(new URL('../../app/study/ncs-sets.json', import.meta.url), 'utf8'));
const SIZES = [['폰 344', 344, 860], ['폰 412', 412, 915], ['폴드 690', 690, 860], ['PC 1280', 1280, 900]], PHONE = [412, 915];
const st = page => page.locator('#studyView .st'), go = page => st(page).locator('[data-st-go]'), next = page => st(page).locator('[data-st-next]'), title = page => st(page).locator('.st-title');
const ask = page => page.locator('.kptu-ask:visible'), view = page => page.evaluate(() => window.KPTURouter?.current);
const over = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const later = (page, sec) => page.clock.setFixedTime(new Date(Date.parse(STUDY_NOW) + sec * 1000));
const today = Math.round(Date.UTC(2027, 0, 4) / 864e5);
async function open(page, [width, height], opts = {}, query = '?view=study&st=ncs') {
  await page.setViewportSize({ width, height });
  const errors = [], loaded = []; page.on('pageerror', e => errors.push(e.message)); page.on('request', r => loaded.push(new URL(r.url()).pathname));
  const srv = studyServer(page, opts); await fakeMic(page, opts.mic);
  await openHome(page, { menuLayout: null, query, now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: srv.install });
  return { ...srv, errors, loaded };
}
// 낱개 문제와 실전 묶음 문제(모의에 섞여 나온다)를 같은 모양 [번호, 자료 글, 물음, 보기, 정답, 해설]으로.
const ALL = [...QUESTIONS, ...SETS.flatMap(s => s.questions.map((q, i) => [`${s.id}-${i + 1}`, s.passage.join(''), q.q, q.o, q.a, q.w]))];
// 지금 보이는 문제의 정답(또는 틀린 답)을 누른다. 문제는 자료 글·물음·보기로 자료 파일에서 찾는다.
async function answer(page, right = true) {
  const opts = st(page).locator('.st-opt'); await expect(opts).toHaveCount(5);
  const seen = [await st(page).locator('.st-src').allTextContents(), await st(page).locator('.st-q').allTextContents(), await opts.allTextContents()].map(x => x.join('|')).join('||');
  const hit = ALL.filter(x => [x[1], x[2], x[3].join('|')].join('||') === seen), q = hit[0]; expect(hit, seen).toHaveLength(1);
  await opts.nth(right ? q[4] - 1 : q[4] % 5).click(); return q;
}
// 모의 문제 from~to(끝은 빼고)를 이어서 누른다. 모의는 누르면 바로 다음 문제를 그리므로 브라우저 안에서 누르고, 문제마다 번호·고른 표시가 맞는지 본다. 다섯째마다 틀린 답.
const answerMock = async (page, from, to, count) => { await expect(st(page).locator('.st-run-head')).toContainText(`모의 ${from + 1}/${count}`); /* 묶음 자료를 받은 뒤에 첫 문제가 열린다 */ await page.evaluate(async ([from, to, count, SETS]) => {
  const { QUESTIONS } = await import(new URL('./study/ncs-items.mjs', location.href)), root = document.querySelector('#studyView .st'), text = sel => [...root.querySelectorAll(sel)].map(x => x.textContent).join('|');
  for (let i = from; i < to; i++) {
    const at = `모의 ${i + 1}/${count}`; if (!text('.st-run-head').includes(at)) throw new Error(`${at}이 아님: ${text('.st-run-head')}`);
    const hit = [...QUESTIONS, ...SETS.flatMap(s => s.questions.map(q => [s.id, s.passage.join(''), q.q, q.o, q.a]))].filter(q => q[1] === text('.st-src') && q[2] === text('.st-q') && q[3].join('|') === text('.st-opt')); if (hit.length !== 1) throw new Error(`${at}: 자료에서 ${hit.length}개 찾음`);
    const opt = root.querySelectorAll('.st-opt')[i % 5 ? hit[0][4] - 1 : hit[0][4] % 5]; opt.click(); if (!opt.classList.contains('is-on')) throw new Error(`${at}: 고른 표시 없음`);
    root.querySelector('[data-st-next]').click();
  }
}, [from, to, count, SETS]); };
const state = body => [{ topic: 'ncs', item: 'state', body }];

for (const [label, ...size] of SIZES) test(`${label}: 하루치를 끝까지 — 걸린 시간·해설이 보이고 넘치지 않으며 진도는 서버에 남는다`, async ({ page }) => {
  const { s, row, errors, loaded } = await open(page, size);
  await expect(st(page).locator('[data-st-tab="ncs"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(go(page)).toHaveText('오늘 공부 시작'); expect(await over(page)).toBeLessThanOrEqual(1);
  expect(loaded.some(p => p.endsWith('/study/history-items.mjs'))).toBe(false); // 다른 보기의 자료는 받지 않는다
  await go(page).click(); await expect(title(page)).toHaveText('중심 내용'); await expect(st(page)).toContainText('보기 문제'); expect(await over(page)).toBeLessThanOrEqual(1);
  await next(page).click();
  for (let i = 0; i < 7; i++) {
    await expect(st(page).locator('.st-run-head')).toContainText(`문제 ${i + 1}/7`); await expect(st(page).locator('[data-st-time]')).toContainText('목표 1:00');
    if (!i) { // 목표 시간을 넘어도 끊지 않고 그대로 풀 수 있다
      await later(page, 75); await expect(st(page).locator('[data-st-time] b')).toHaveText('1:15'); await expect(st(page).locator('[data-st-time] b')).toHaveClass(/is-warn/);
    }
    const q = await answer(page, i !== 1); await expect(st(page).locator('.st-why')).toContainText(q[5]); await expect(st(page).locator('.st-why b')).toHaveText(i === 1 ? `정답: ${q[3][q[4] - 1]}` : '맞았어요');
    expect(await over(page)).toBeLessThanOrEqual(1); await next(page).click();
  }
  await expect(title(page)).toHaveText('1일차 끝 · 중심 내용'); await expect(st(page)).toContainText('7문제 가운데 6개를 맞혔고, 한 문제에 평균 0:10');
  await expect.poll(() => row('ncs', 'state')?.body.done?.[0]).toEqual({ d: today, ok: 6, all: 7 }); expect(row('ncs', 'state').body.cur).toBeNull();
  for (const w of s.writes) expect(w.topic).toBe('ncs');
  await next(page).click(); await expect(go(page)).toHaveText('하나 더 하기'); await expect(st(page)).toContainText('2일차 · 수리 · 거리·속력·시간');
  await expect(st(page)).toContainText('실제 기출이 아니라'); expect(errors).toEqual([]);
});

test('자료는 이 보기를 처음 열 때만 받고, 멈춘 자리에서 이어 한다(뒤로가기·새로 고침)', async ({ page }) => {
  const { errors, loaded, row } = await open(page, PHONE, {}, '?view=study'), items = () => loaded.filter(p => p.endsWith('/study/ncs-items.mjs')).length;
  await expect(go(page)).toBeVisible(); expect(items()).toBe(0);
  await st(page).locator('[data-st-tab="ncs"]').click(); await expect(st(page).locator('[data-st-area]')).toHaveCount(10); expect(items()).toBe(1); expect(page.url()).toContain('st=ncs');
  await go(page).click(); await next(page).click(); await answer(page); await next(page).click(); await expect(st(page).locator('.st-run-head')).toContainText('문제 2/7');
  await page.goBack(); await expect(go(page)).toHaveText('이어서 하기'); await expect(st(page)).toContainText('1일차 · 의사소통 · 중심 내용'); await expect(ask(page)).toHaveCount(0); // 하루치는 진도가 남으므로 묻지 않는다
  await expect.poll(() => row('ncs', 'state')?.body.cur?.n).toBe(1);
  await page.reload(); await expect(go(page)).toHaveText('이어서 하기', { timeout: 10000 }); await go(page).click();
  await expect(st(page).locator('.st-run-head')).toContainText('문제 2/7'); expect(errors).toEqual([]);
});

test('틀린 것은 복습으로 먼저 나오고 많아야 10개. 복습 뒤 푸는 법으로 이어진다', async ({ page }) => {
  const box = Object.fromEntries(Array.from({ length: 13 }, (_, i) => [`q${41 + i}`, { b: 0, d: today, w: 1 }]));
  const { row } = await open(page, PHONE, { rows: state({ box, qs: {}, done: {} }) });
  await expect(st(page)).toContainText('복습 10개 → 푸는 법 → 문제 7개'); await expect(st(page).getByRole('button', { name: '복습만 13개' })).toBeVisible();
  await go(page).click();
  for (let i = 0; i < 10; i++) { await expect(st(page).locator('.st-run-head')).toContainText(`복습 ${i + 1}/10`); await answer(page, i > 0); await next(page).click(); }
  await expect(title(page)).toHaveText('중심 내용');
  await expect.poll(() => row('ncs', 'state').body.box.q41).toEqual({ b: 0, d: today + 1, w: 2 }); expect(row('ncs', 'state').body.box.q42).toEqual({ b: 1, d: today + 3, w: 1 });
});

test('영역별 풀기는 그 영역 문제만 10개, 묻기는 문제·표·해설을 보내고 답을 보인다', async ({ page }) => {
  const { s } = await open(page, PHONE); await st(page).locator('[data-st-area="수리"]').click();
  for (let i = 0; i < 10; i++) { await expect(st(page).locator('.st-run-head')).toContainText(`수리 ${i + 1}/10`); const q = await answer(page); expect(q[0]).toBeGreaterThan(40); expect(q[0]).toBeLessThan(91);
    if (!i) { await st(page).getByRole('button', { name: '더 쉽게 설명' }).click(); await expect(st(page).locator('.st-answer')).toHaveText('쉽게 말하면 이런 뜻이에요.'); expect(s.asks[0].kind).toBe('study_ask'); expect(s.asks[0].about.split('\n')[0]).toContain('과목: 직업기초능력(NCS) 수리'); expect(s.asks[0].about).toContain(q[5]); if (q[6]) expect(s.asks[0].about).toContain(q[6].r[0].join(' | ')); }
    await next(page).click(); }
  await expect(title(page)).toHaveText('수리 끝');
});

for (const [k, name, count, areas] of [[3, '세 영역 30문제', 30, 3], [10, '열 영역 40문제', 40, 10]]) test(`모의 ${name}: 영역별 맞은 수와 걸린 시간, 점수가 남는다`, async ({ page }) => {
  const { row, errors } = await open(page, PHONE); await st(page).locator(`[data-st-mock="${k}"]`).click();
  await expect(st(page)).toContainText(`남은 시간 ${k === 3 ? 30 : 45}:00`);
  const head = i => expect(st(page).locator('.st-run-head')).toContainText(`모의 ${i + 1}/${count}`);
  await head(0); await answer(page, false); await later(page, 90); await next(page).click(); await head(1);
  await answerMock(page, 1, count - 1, count); await head(count - 1); await answer(page, (count - 1) % 5 !== 0);
  await expect(next(page)).toHaveText('채점하기'); await next(page).click();
  await expect(title(page)).toHaveText('80점'); const rows = st(page).locator('.st-table').first().locator('tr'); await expect(rows).toHaveCount(areas + 2);
  await expect(rows.nth(1).locator('td')).toHaveText(['의사소통', k === 3 ? '8/10' : '3/4', '1:30']); await expect(rows.last().locator('td')).toHaveText(['모두', `${count * .8}/${count}`, '1:30']);
  await expect(st(page).locator('details')).toHaveCount(count * .2); await expect.poll(() => row('ncs', 'state')?.body.mocks).toEqual([{ d: today, p: 80, k }]);
  await next(page).click(); await expect(st(page)).toContainText(`${name}: 80점`); expect(await over(page)).toBeLessThanOrEqual(1); expect(errors).toEqual([]);
});

test('모의 시간이 끝나면 저절로 채점하고, 묻던 창은 닫힌다', async ({ page }) => {
  const { row } = await open(page, PHONE); await st(page).locator('[data-st-mock="3"]').click(); await answer(page);
  await st(page).locator('[data-st-quit]').click(); await expect(ask(page)).toBeVisible();
  await later(page, 1801); await expect(title(page)).toHaveText('3점'); await expect(ask(page)).toHaveCount(0);
  await expect.poll(() => row('ncs', 'state')?.body.mocks?.length).toBe(1);
});

// 다른 화면으로 가기. 라우터는 그 화면 프로그램을 처음 받은 뒤에 묻는다(느린 컴퓨터에서는 몇 초) — 다 받은 것을 보고 간다.
const goGoals = page => page.evaluate(async () => { await window.KPTUViewLoader.load('goals'); window.KPTURouter.go('goals'); });
for (const [tab, query] of [['NCS', '?view=study&st=ncs'], ['한국사', '?view=study']]) test(`${tab} 모의 중 나가면 묻는다: [나가기]·뒤로가기·다른 화면 모두, 머물면 고른 답 그대로`, async ({ page }) => {
  const { s, errors } = await open(page, PHONE, {}, query);
  const start = () => (tab === 'NCS' ? st(page).locator('[data-st-mock="3"]') : st(page).getByRole('button', { name: /^모의 25문제/ })).click();
  const stay = async () => { await expect(ask(page)).toContainText('모의를 그만할까요?'); await ask(page).getByRole('button', { name: '머물기' }).click(); await expect(ask(page)).toHaveCount(0); await expect(st(page).locator('.st-run-head')).toContainText('모의 2/'); await expect(st(page).locator('.st-opt.is-on')).toHaveCount(1); };
  await start(); await next(page).click(); await st(page).locator('.st-opt').first().click();
  await st(page).locator('[data-st-quit]').click(); await stay();
  await page.goBack(); await stay();
  await goGoals(page); await stay(); expect(await view(page)).toBe('study');
  // 답하고 나가면 처음 화면, 채점 기록 없음
  await st(page).locator('[data-st-quit]').click(); await ask(page).getByRole('button', { name: '나가기' }).click(); await expect(go(page)).toBeVisible();
  await start(); await expect(st(page).locator('.st-run-head')).toContainText('모의 1/'); await page.goBack(); await ask(page).getByRole('button', { name: '나가기' }).click(); await expect(go(page)).toBeVisible(); expect(await view(page)).toBe('study');
  await start(); await expect(st(page).locator('.st-run-head')).toContainText('모의 1/'); await goGoals(page); await ask(page).getByRole('button', { name: '나가기' }).click(); await expect.poll(() => view(page)).toBe('goals');
  await page.evaluate(() => window.KPTURouter.go('study')); await expect(go(page)).toBeVisible();
  for (const w of s.writes) expect(w.body.body?.mocks || []).toEqual([]); expect(errors).toEqual([]);
});

// 푸는 중에 메뉴의 [공부]를 다시 누름(PC 왼쪽 메뉴·폰 생활 줄). 빈 화면이 되거나 묻지 않고 답이 사라지면 안 된다.
const again = page => page.locator('[data-nav-key^="study"]:visible, .menu-sub-tabs-dock:visible button:text-is("공부")').first().click();
const RUNS = [['한국사 하루치', '?view=study', '[data-st-go]', false], ['한국사 모의', '?view=study', 'button:text-matches("^모의 25문제")', true], ['NCS 하루치', '?view=study&st=ncs', '[data-st-go]', false], ['NCS 모의', '?view=study&st=ncs', '[data-st-mock="3"]', true], ['말하기 3문제', '?view=study&st=speak', '[data-st-go]', false], ['말하기 전체 모의', '?view=study&st=speak', '[data-st-mock]', true]];
for (const [label, size] of [['폰 412', PHONE], ['PC 1280', [1280, 900]]]) for (const [name, query, sel, asks] of RUNS) test(`${label} ${name} 중 [공부]를 다시 누르면 ${asks ? '묻고, 머물면 그대로·나가면' : '묻지 않고'} 그 과목 처음 화면`, async ({ page }) => {
  const { errors } = await open(page, size, {}, query), tabNow = await st(page).locator('[data-st-tab][aria-pressed="true"]').textContent(), head = st(page).locator('.st-run-head');
  for (let turn = 0; turn < 2; turn++) {
    await st(page).locator(sel).click(); await expect(head).toBeVisible(); await again(page);
    if (asks) { await expect(ask(page)).toContainText('모의를 그만할까요?'); await ask(page).getByRole('button', { name: '머물기' }).click(); await expect(ask(page)).toHaveCount(0); await expect(head).toBeVisible(); await again(page); await ask(page).getByRole('button', { name: '나가기' }).click(); }
    await expect(head).toHaveCount(0); await expect(ask(page)).toHaveCount(0); await expect(go(page)).toBeVisible(); await expect(st(page).locator('[data-st-tab][aria-pressed="true"]')).toHaveText(tabNow);
    await expect(go(page)).toHaveText(/하루치/.test(name) ? '이어서 하기' : name.startsWith('말하기') ? /^3문제/ : '오늘 공부 시작');
    if (!query.endsWith('study')) await expect.poll(() => new URL(page.url()).searchParams.get('st')).toBe(query.split('st=')[1]);
  }
  if (name.startsWith('말하기')) expect(await page.evaluate(() => window.__micStops === window.__micOpens)).toBe(true);
  // 새로 고쳐도 같은 과목, 다시 풀다 뒤로가기는 여전히 한 겹
  await st(page).locator(sel).click(); await expect(head).toBeVisible(); await page.goBack(); if (asks) await ask(page).getByRole('button', { name: '나가기' }).click();
  await expect(go(page)).toBeVisible(); expect(await view(page)).toBe('study'); await page.reload(); await expect(st(page).locator('[data-st-tab][aria-pressed="true"]')).toHaveText(tabNow, { timeout: 10000 }); expect(errors).toEqual([]);
});

// 말하기 전체 모의(약 20분): 시계는 보통 빠르기라 확인하는 동안 첫 문제(답변까지 90초)를 벗어나지 않는다. 끝까지 갈 때만 toResult가 단계를 보며 건너뛴다.
const SPEAK = '?view=study&st=speak', heard = n => `This is my sample answer number ${n}.`, field = (page, n) => st(page).locator('.st-one textarea').nth(n - 1), quitRun = page => st(page).locator('[data-st-quit]').click(), kept = s => s.rows.filter(r => r.topic === 'speaking').length;
const stay = async page => { await expect(ask(page)).toContainText('모의를 그만할까요?'); await ask(page).getByRole('button', { name: '머물기' }).click(); await expect(ask(page)).toHaveCount(0); };
const startSpeak = async page => { await st(page).locator('[data-st-mock]').click(); await expect(st(page).locator('.st-run-head')).toContainText('1번'); };
async function toResult(page) {
  await page.evaluate(async () => {
    // 이 안에서만: 준비·답변 시계를 건너뛰고(skip), 0.5초까지의 짧은 쉼을 10분의 1로 줄인다. 소리를 잰 횟수(heard)를 보아 녹음은 두 번 잰 뒤에 끝낸다.
    const root = document.querySelector('#studyView .st'), now = performance.now.bind(performance), { setTimeout: later, setInterval: every } = window, ear = AnalyserNode.prototype, hear = ear.getFloatTimeDomainData, short = ms => (ms <= 500 ? ms / 10 : ms);
    let extra = 0, heard = 0, at = '', from = 0; performance.now = () => now() + extra;
    window.setTimeout = (f, ms, ...rest) => later(f, short(ms), ...rest); window.setInterval = (f, ms, ...rest) => every(f, short(ms), ...rest); ear.getFloatTimeDomainData = function (a) { heard++; return hear.call(this, a); };
    for (let head; (head = root.querySelector('.st-run-head')); await new Promise(r => later(r, 10))) {
      const phase = root.querySelector('.st-phase').textContent, key = head.textContent + phase; if (key !== at) { at = key; from = heard; }
      if (phase === '준비' || phase === '표 읽기' || (phase === '녹음 중' && heard >= from + 2)) extra += 6e4;
    }
    window.setTimeout = later; window.setInterval = every; ear.getFloatTimeDomainData = hear;
  });
  await expect(st(page).locator('.st-one textarea')).toHaveCount(11);
}
test('말하기 전체 모의를 푸는 중에는 [나가기]·뒤로가기·다른 화면 모두 묻고, 머물면 그 문제 그대로', async ({ page }) => {
  const { s, errors } = await open(page, PHONE, {}, SPEAK); await startSpeak(page);
  await quitRun(page); await stay(page); await page.goBack(); await stay(page); await goGoals(page); await stay(page);
  expect(await view(page)).toBe('study'); await expect(st(page).locator('.st-run-head')).toContainText('1번'); expect(s.asks).toEqual([]); expect(errors).toEqual([]);
});

test('말하기 전체 모의: 답이 모두 글로 저장된 뒤에는 묻지 않고 나간다', async ({ page }) => {
  const { s, errors } = await open(page, PHONE, {}, SPEAK); await startSpeak(page); await toResult(page); await expect(field(page, 11)).toHaveValue(heard(11));
  await quitRun(page); await expect(go(page)).toBeVisible(); await expect(ask(page)).toHaveCount(0); await expect.poll(() => kept(s)).toBe(11); expect(errors).toEqual([]);
});

// 보낸 소리 가운데 miss 차례는 못 받아쓴 것으로 답한다.
const partly = miss => ({ ai: { study_hear: b => ({ texts: b.clips.map((_, i) => (miss.now.includes(i + 1) ? '' : heard(i + 1))) }) } });
test('말하기 전체 모의: 일부만 받아썼으면 나갈 때 묻고, 머물면 답이 그대로', async ({ page }) => {
  const { s, errors } = await open(page, PHONE, partly({ now: [2, 9, 11] }), SPEAK); await startSpeak(page); await toResult(page); await expect(st(page)).toContainText('3개는 받아쓰지 못했어요'); await expect.poll(() => kept(s)).toBe(8);
  await quitRun(page); await stay(page); await expect(field(page, 1)).toHaveValue(heard(1)); await expect(field(page, 9)).toHaveValue(''); expect(errors).toEqual([]);
});

test('말하기 전체 모의: [받아쓰기 다시]는 못 받아쓴 답만 보내고, 남은 것을 직접 적으면 묻지 않고 나간다', async ({ page }) => {
  const miss = { now: [2, 9, 11] }, { s, errors } = await open(page, PHONE, partly(miss), SPEAK); await startSpeak(page); await toResult(page); await expect(st(page)).toContainText('3개는 받아쓰지 못했어요');
  miss.now = [2]; await st(page).getByRole('button', { name: '받아쓰기 다시' }).click(); await expect(st(page)).toContainText('1개는 받아쓰지 못했어요'); expect(s.asks.map(a => a.clips.length)).toEqual([11, 3]);
  await expect(field(page, 2)).toHaveValue(heard(1)); await expect(field(page, 9)).toHaveValue(''); await expect(field(page, 11)).toHaveValue(heard(3));
  await field(page, 9).fill('I typed this answer.'); await quitRun(page); await expect(go(page)).toBeVisible(); await expect(ask(page)).toHaveCount(0); await expect.poll(() => kept(s)).toBe(11); expect(errors).toEqual([]);
});

const redo = page => st(page).getByRole('button', { name: '같은 문제 다시' }).click(), opens = page => page.evaluate(() => window.__micOpens);
test('말하기 전체 모의: 못 받아쓴 답이 있으면 [같은 문제 다시]도 묻고, 머물거나 마이크를 못 열면 답이 그대로', async ({ page }) => {
  const { errors } = await open(page, PHONE, partly({ now: [2] }), SPEAK); await startSpeak(page); await toResult(page); await expect(st(page)).toContainText('1개는 받아쓰지 못했어요');
  await redo(page); await expect(ask(page)).toContainText('다시 시작할까요?'); await ask(page).getByRole('button', { name: '머물기' }).click(); await expect(ask(page)).toHaveCount(0); await expect(field(page, 1)).toHaveValue(heard(1)); expect(await opens(page)).toBe(1);
  await page.evaluate(() => { const m = navigator.mediaDevices; window.__realMic = m.getUserMedia; m.getUserMedia = async () => { throw new DOMException('denied', 'NotAllowedError'); }; });
  await redo(page); await ask(page).getByRole('button', { name: '다시 하기' }).click(); await expect(page.locator('.kptu-notice:visible').last()).toContainText('마이크를 허용해야');
  await expect(field(page, 1)).toHaveValue(heard(1)); await quitRun(page); await stay(page); // 화면이 살아 있고 여전히 묻는다
  await page.evaluate(() => { navigator.mediaDevices.getUserMedia = window.__realMic; });
  await redo(page); await ask(page).getByRole('button', { name: '다시 하기' }).click(); await expect(st(page).locator('.st-run-head')).toContainText('1번'); expect(await opens(page)).toBe(2); expect(errors).toEqual([]);
});

test('말하기 전체 모의: 답이 모두 저장됐으면 [같은 문제 다시]는 묻지 않는다', async ({ page }) => {
  await open(page, PHONE, {}, SPEAK); await startSpeak(page); await toResult(page); await expect(field(page, 11)).toHaveValue(heard(11));
  await redo(page); await expect(st(page).locator('.st-run-head')).toContainText('1번'); await expect(ask(page)).toHaveCount(0);
});

test('채점 뒤 틀린 문제 줄에는 물음이 한 줄로 보이고, 펼치면 정답과 해설', async ({ page }) => {
  await open(page, [344, 860]); await st(page).locator('[data-st-mock="3"]').click(); await answerMock(page, 0, 29, 30); await next(page).click();
  const row = st(page).locator('details').first(), sum = row.locator('summary');
  await expect(sum).toContainText('의사소통'); const text = await sum.textContent(); expect(ALL.some(x => text.endsWith(x[2]))).toBe(true);
  for (const one of await st(page).locator('details summary').all()) expect(await one.evaluate(e => e.getBoundingClientRect().height)).toBeLessThan(40);
  await sum.click(); await expect(row).toContainText('내 답:'); await expect(row).toContainText('정답:'); expect(await over(page)).toBeLessThanOrEqual(1);
});

test('저장이 안 되면 알리고 다시 저장하면 남는다', async ({ page }) => {
  const { s, row } = await open(page, PHONE); s.fail = true; await go(page).click();
  const notice = page.locator('.kptu-notice:visible').last(); await expect(notice).toContainText('진도를 저장하지 못했어요');
  s.fail = false; await notice.getByRole('button', { name: '다시 저장' }).click(); await expect.poll(() => row('ncs', 'state')?.body.cur?.i).toBe(0);
});

for (const width of [344, 412, 690, 1280]) test(`폭 ${width}: 모든 문제의 표·자료·보기가 칸 안에 다 들어온다`, async ({ page }) => {
  await open(page, [width, 860]); await expect(go(page)).toBeVisible();
  const wide = await page.evaluate(async () => {
    const [{ QUESTIONS, LESSONS }, { grid, el, button }] = await Promise.all([import(new URL('./study/ncs-items.mjs', location.href)), import(new URL('./study/dom.js', location.href))]);
    const host = document.querySelector('#studyView .st-body'), bad = [];
    for (const [id, text, table, opts] of [...QUESTIONS.map(q => [q[0], q[1], q[6], q[3]]), ...LESSONS.map(c => [c.t, c.x.s, c.x.tb, []])]) {
      const box = [text && el('div', { class: 'st-src', textContent: text }), table && grid(table), ...opts.map(t => button(t, 'st-opt', null))].filter(Boolean); host.replaceChildren(...box);
      for (const b of box) if (b.scrollWidth > b.clientWidth + 1) bad.push(`${id} ${b.className} ${b.scrollWidth}>${b.clientWidth}`);
      if (document.documentElement.scrollWidth > document.documentElement.clientWidth) bad.push(`${id} 화면`);
    }
    return bad;
  });
  expect(wide).toEqual([]);
});
