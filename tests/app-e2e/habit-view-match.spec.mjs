import { test, expect } from '@playwright/test';
import { writeFileSync, mkdirSync } from 'node:fs';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer } from './helpers/repeat-server.mjs';
import { habitViewFixture, HV_NOW, farSession } from './helpers/habit-view-fixture.mjs';
// HABITAPPLY(사용자 결정 12/15 "이 화면 그대로 딱 빼다박은 정도로 똑같이"): 확정 시안 파일(docs/design/approved/habit-view.html)과
// 앱 습관 시트를 같은 가짜 자료로 열어, 화면에 보이는 요소를 하나하나 짝지어 비교한다(폰 412 · 폴드 884 · PC 1280 × 밝게 · 어둡게).
// 비교: 글자 크기·굵기·줄 높이·글자색·바탕색, 줄 수(글이 몇 줄로 꺾였나), 폭·높이, 머리 줄 기준 자리(1px 안), 글자.
// 짝짓기: 시안 클래스 X ↔ 앱 클래스 hv-X(앱 공용 이름과 부딪히지 않게 앞에 hv-만 붙였다). 시안 전용(조종 줄·손잡이·안내 mock-tip)과
// 앱 전용(그날 기록 칸·휴지통 줄)은 빼고 본다. 머리 줄의 시안 [+ 습관]은 사용자 결정(12/15)으로 앱에서 뺐으니 시안 쪽에서도 빼고 본다(승인본 파일은 그대로). 달리기 설정의 '같이 적는 칸(거리·시간)' 줄은 서버 칸이 생긴 뒤 따로 넣으므로(DB 먼저) 이번 비교에서 뺀다. 다른 곳이 하나라도 있으면 실패하고, 표를 test-results/habit-view-match/에 남긴다.
const MOCK = 'http://127.0.0.1:8123/docs/design/approved/habit-view.html';
const IDS = ['meal', 'drink', 'run', 'gym', 'walk', 'read'];
// 글자가 일부러 다른 곳: 세부 달력 위 안내 한 줄(시안 '(지금 동작 그대로)'는 시안 설명이라 앱 말로, 독서는 앱에서 칠하기가 되어 그 안내) — 자리·글자 모양은 그대로 비교하고 글자와 그 글자 폭만 뺀다.
const TEXT_OK = new Set(['hv-meta@cal-head']);

function collect({ root, anchor, mock }) {
  const R = document.querySelector(root), A = R.querySelector(anchor).getBoundingClientRect();
  const skip = el => mock ? el.matches('.sheet-grip,.mock-tip,.ed-row:has(.ed-ck),.sheet-head .row-act') : el.matches('.hrp-pick,[data-repeat-trash],.hrp-old,.hrp-form,.hv-pad');
  const out = [], gone = mock ? [...R.querySelectorAll('.ed-row:has(.ed-ck)')].map(e => { const g = e.getBoundingClientRect(); return { top: g.top, bottom: g.bottom, h: g.height }; }) : []; // 뺀 줄(시안에만 있는 줄)의 자리 — 그 아래 요소의 y·그것을 품은 요소의 높이에서 뺀다
  const lines = el => {
    const texts = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim());
    if (!texts.length) return 0;
    const tops = new Set();
    for (const t of texts) { const r = document.createRange(); r.selectNodeContents(t); for (const q of r.getClientRects()) if (q.width > 0) tops.add(Math.round(q.top)); }
    return tops.size;
  };
  const walk = (el, path) => {
    for (const c of el.children) {
      if (skip(c)) continue;
      const cs = getComputedStyle(c);
      if (cs.display === 'none') continue;
      if (cs.display === 'contents') { walk(c, path); continue; }
      const cls = [...c.classList].map(x => (mock ? 'hv-' + x : x)).filter(x => x.startsWith('hv-')).sort();
      const r0 = c.getBoundingClientRect(), up = gone.filter(g => g.bottom <= r0.top + 0.5).reduce((n, g) => n + g.h, 0), inner = gone.filter(g => g.top >= r0.top - 0.5 && g.bottom <= r0.bottom + 0.5).reduce((n, g) => n + g.h, 0);
      const r = { x: r0.x, y: r0.y - up, width: r0.width, height: r0.height - inner }, own = [...c.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').replace(/\s+/g, ' ').trim();
      const key = (cls[0] || c.tagName.toLowerCase()) + (c.closest(mock ? '.cal-head' : '.hv-cal-head') ? '@cal-head' : '');
      out.push({ path: `${path}>${c.tagName.toLowerCase()}${cls.length ? '.' + cls.join('.') : ''}`, tag: c.tagName.toLowerCase(), cls: cls.join('.'), key,
        fs: cs.fontSize, fw: cs.fontWeight, lh: cs.lineHeight, color: cs.color, bg: cs.backgroundColor,
        x: Math.round((r.x - A.x) * 2) / 2, y: Math.round((r.y - A.y) * 2) / 2, w: Math.round(r.width * 2) / 2, h: Math.round(r.height * 2) / 2, lines: lines(c), text: own });
      walk(c, `${path}>${c.tagName.toLowerCase()}${cls[0] ? '.' + cls[0] : ''}`);
    }
  };
  walk(R, '');
  return out;
}
const sameTag = (a, b) => a.tag === b.tag || (/\bhv-cd\b/.test(a.cls) && /^(span|button)$/.test(a.tag) && /^(span|button)$/.test(b.tag));
function compare(name, mock, app) {
  const diffs = [];
  if (mock.length !== app.length) diffs.push({ name, at: '-', what: '요소 수', mock: mock.length, app: app.length });
  const n = Math.min(mock.length, app.length);
  for (let i = 0; i < n; i++) {
    const m = mock[i], a = app[i], at = `${i} ${m.path}`;
    if (m.cls !== a.cls || !sameTag(m, a)) { diffs.push({ name, at, what: '짝(태그·클래스)', mock: `${m.tag}.${m.cls}`, app: `${a.tag}.${a.cls}` }); break; }
    for (const k of ['fs', 'fw', 'lh', 'color', 'bg', 'lines']) if (m[k] !== a[k]) diffs.push({ name, at, what: k, mock: m[k], app: a[k] });
    for (const k of ['x', 'y', 'w', 'h']) if (Math.abs(m[k] - a[k]) > 1 && !(k === 'w' && TEXT_OK.has(m.key))) diffs.push({ name, at, what: k, mock: m[k], app: a[k] });
    if (m.text !== a.text && !TEXT_OK.has(m.key)) diffs.push({ name, at, what: '글자', mock: m.text, app: a.text });
  }
  return diffs;
}

for (const [width, mobile] of [[412, true], [884, true], [1280, false]]) for (const theme of ['light', 'dark']) {
  test(`${width} ${theme}: 습관 카드 목록·세부 6개·설정 6개가 확정 시안과 요소마다 같다(글자 크기·굵기·줄 높이·색·바탕·줄 수·폭·자리)`, async ({ browser }) => {
    test.setTimeout(120000);
    const opts = { viewport: { width, height: 1000 }, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1, colorScheme: theme };
    const appCtx = await browser.newContext(opts), page = await appCtx.newPage();
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    const srv = repeatServer(page, habitViewFixture());
    await openHome(page, { repeatLine: true, beforeLoad: async () => { await srv.install(); await farSession(page); }, now: HV_NOW });
    await page.locator('#journalRoot [data-journal-repeat] [data-repeat-open]').click();
    await page.locator('[data-repeat-sheet] .hv-card').first().waitFor();
    await page.addStyleTag({ content: '.hv .hv-notes{display:none}' }); // 근력 운동 그날 내용 줄(HV6, 2026-12-25 사용자 결정)은 시안 뒤에 더한 앱 전용 줄 — 빼고 잰다
    await page.waitForTimeout(300);
    const mockCtx = await browser.newContext({ ...opts, viewport: { width: width + 40, height: 1000 }, colorScheme: 'light' }), mp = await mockCtx.newPage();
    await mp.goto(MOCK);
    await mp.locator(`.mock-seg[data-set=w] button[data-v="${width}"]`).click();
    await mp.locator(`.mock-seg[data-set=theme] button[data-v="${theme === 'dark' ? 'dark' : 'light'}"]`).click();
    const all = [], shots = `test-results/habit-view-match/${width}-${theme}`;
    mkdirSync(shots, { recursive: true });
    const one = async (name, anchors) => {
      // 사용자 결정(12/15)으로 앱에서 뺀 시안 머리 [+ 습관]은 시안 화면에서도 걷어 내고 잰다(건너뛰기만 하면 머리 줄 높이·빈칸 폭이 시안 쪽만 달라진다).
      if (name === 'cards') await mp.evaluate(() => document.querySelector('#sheet .sheet-head .row-act')?.remove());
      // 근력 설정의 '무게·횟수는 적지 않아요'는 [운동 넣기](HV7, 2026-12-25 사용자 결정)로 바뀐 말 — 시안 쪽 글도 바꿔 놓고 잰다.
      if (name === 'edit-gym') await mp.evaluate(() => { for (const el of document.querySelectorAll('#sheet *')) if (!el.children.length && el.textContent === '무게·횟수는 적지 않아요') el.textContent = '무게·횟수는 그날 내용의 [운동 넣기]에 적어요'; });
      const m = await mp.evaluate(collect, { root: '#sheet', anchor: anchors[0], mock: true });
      const a = await page.evaluate(collect, { root: '[data-repeat-sheet]', anchor: anchors[1], mock: false });
      expect(m.length, `${name}: 비교한 요소 수`).toBeGreaterThan(name === 'cards' ? 400 : name.startsWith('edit') ? 12 : 60); // 빈 비교로 통과하지 않게
      all.push(...compare(name, m, a));
      await mp.locator('#sheet').screenshot({ path: `${shots}/${name}-mock.png` });
      await page.locator('[data-repeat-sheet]').screenshot({ path: `${shots}/${name}-app.png` });
    };
    await one('cards', ['.sheet-head', '.hv-sheet-head']);
    for (const id of IDS) {
      await mp.locator(`#sheet [data-open="${id}"]`).click();
      await page.locator(`[data-repeat-card="${id}"]`).click();
      await page.locator(`[data-repeat-item="${id}"]`).waitFor();
      await one(`detail-${id}`, ['.detail-head', '.hv-detail-head']);
      await mp.locator(`#sheet [data-edit="${id}"]`).click();
      await page.locator(`[data-repeat-edit="${id}"]`).click();
      await page.locator(`[data-repeat-edit-box="${id}"]`).waitFor();
      await one(`edit-${id}`, ['.detail-head', '.hv-detail-head']);
      await mp.locator('#sheet .detail-head [data-ed-cancel]').click();
      await page.locator('.hv-detail-head [data-hv-ed-cancel]').click();
      await page.locator(`[data-repeat-item="${id}"]`).waitFor();
      await mp.locator('#sheet [data-back]').click();
      await page.locator('[data-repeat-detail-back]').click();
      await page.locator('[data-repeat-sheet] .hv-cards').waitFor();
    }
    writeFileSync(`${shots}/diffs.json`, JSON.stringify(all, null, 1));
    expect(errors).toEqual([]);
    expect(all.slice(0, 40)).toEqual([]);
    await appCtx.close(); await mockCtx.close();
  });
}
