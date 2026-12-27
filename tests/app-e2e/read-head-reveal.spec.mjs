import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { clickSheetSub, clickView } from './helpers/shell-navigation.mjs';
// V91-RD1 읽기-머리다시보기(사용자 2026-12-08 12:48, 시안 확인 "맞아", docs/design/approved/read-head-reveal.html):
// 글 읽기 화면(읽을 거리·추천 = 같은 글 화면, 저장한 글)에서 아래로 밀면 글 머리(매체·날짜 줄·제목·원문 막대)가 지금처럼 사라지고,
// 위로 조금 밀면 그 머리가 화면 맨 위에 붙어 다시 보이며, 맨 위까지 올라가면 원래 자리다. 머리가 나타나도 글이 밀리지 않고(겹쳐 붙음),
// 작게 흔드는 스크롤에는 반응하지 않고, 원문 막대 단추([복사])는 붙은 채로도 눌린다. 글을 고르는 중에는 새로 보이지 않는다.
// 폰 412(손가락 기기·화면 스크롤)·PC 1280(휠·오른쪽 칸 안 스크롤) 모두. 글·서버는 모두 가상.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const KO = 'a2000000-0000-4000-8000-000000000002';
const RA = 'a8000000-0000-4000-8000-000000000001';
const PARAS = 60;
const para = n => `문단 ${n}: 가상 이야기 ${n}번째 대목이에요. 현장 상황을 하나씩 짚어 보며 길게 이어지는 설명이 계속돼요. 같은 말을 돌려 쓰지 않으려고 번호를 붙였어요.`;
const TEXTS = Array.from({ length: PARAS }, (_, i) => para(i + 1));
const post = { id: KO, source_key: 'ex-a', kind: 'statement', lang: 'ko', title: '가상 글 2', title_ko: null, url: 'https://example.org/statement/2', published_at: '2026-10-06T00:30:00Z', fetched_at: '2026-10-06T00:40:00Z', summary_ko: '가상 요약.', key_sentences: [], has_body: true, author: null, body_ko: null };
const SOURCES = [{ key: 'ex-a', name: '가상매체', group: 'labor', lang: 'ko' }];
const DETAIL = { level: 'full', summary: '가상 상세 요약.', key_sentences: [], relevance: null, implications: { kptu: '가상 시사점.', labor: '' }, related: [], generated_at: '2026-10-06T01:00:00Z', context_at: null };
const READING = { id: RA, url: 'https://example.com/a', title: '가상 긴 저장한 글 제목이 두 줄쯤 되도록 조금 길게 적어 둔 제목이에요', site: 'example.com', saved_at: '2026-11-22T01:00:00Z', read_at: '2026-11-22T02:00:00Z', body_state: 'ok', body_at: '2026-11-22T01:00:10Z', business_area_id: null, updated_at: '2026-11-22T02:00:00Z', body: TEXTS.join('\n\n') };

async function server(page) {
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method(), q = u.searchParams;
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const body = req.postDataJSON?.() ?? null;
    if (p === '/functions/v1/outside-feed') return ok({ ok: true, sources: SOURCES });
    if (p === '/functions/v1/news-feed') return ok({ ok: true, sources: [], limits: {} });
    if (p === '/functions/v1/ai-assist') return body?.kind === 'now_detail' ? ok({ ok: true, kind: 'now_detail', detail: DETAIL, stale: false }) : ok({ ok: true, ran: false, added: 0 });
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    const id = (q.get('id') || '').replace(/^eq\./, '');
    if (table === 'app_outside_articles') return ok([post]);
    if (table === 'app_outside_article_bodies') return ok([{ state: 'ok', reason: null, blocks: TEXTS.map(text => ({ t: 'p', text })) }]);
    if (table === 'app_reading_items') {
      if (method !== 'GET') return ok([]);
      if (q.get('news_article_id') || q.get('outside_article_id')) return ok([]);
      const { body: b, ...rest } = READING;
      return ok(id && id !== RA ? [] : [(q.get('select') || '').includes('body') ? READING : rest]);
    }
    if (table === 'app_outside_reads' || table === 'app_feed_reads') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table === 'app_outside_sources') return ok(SOURCES.map(x => ({ source_key: x.key, enabled: true, last_ok_at: '2026-10-05T09:07:00Z', last_error: null })));
    if (table === 'app_outside_seen') return ok([{ seen_at: '2026-10-06T00:00:00Z' }]);
    if (table.startsWith('app_now_') || table.startsWith('app_news_') || table.startsWith('app_outside_') || table === 'app_notes' || table === 'app_note_comments' || table === 'app_memos') return method === 'GET' ? ok([]) : route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    return route.fallback();
  });
}
const root = page => page.locator('#outsideRoot');
async function start(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied.push(t); }, write: async () => {} } });
  });
  await openHome(page);
  await server(page);
  return errors;
}
async function openOutside(page, width) {
  if (width <= 760) { await page.locator('#mobileMenuTab').click(); await clickSheetSub(page, 'outside'); }
  else await clickView(page, 'outside');
  await expect(page.locator('#outsideView')).toBeVisible();
  await pickNowGroup(page, 'movement');
  await root(page).locator(`[data-os-list] [data-nw-key="outside:${KO}"] .now-open`).click();
  await expect(root(page).locator('[data-now-detail] [data-nd-prose] p').first()).toHaveText(TEXTS[0]);
}
async function openReading(page) {
  await page.evaluate(() => window.KPTURouter.go('reading'));
  await expect(page.locator('#readingView')).toBeVisible();
  await page.locator(`#readingView [data-rd-open="${RA}"]`).click();
  await expect(page.locator('#readingView [data-rd-prose] p').first()).toHaveText(TEXTS[0]);
}
const SPOT = {
  outside: { head: '#outsideRoot [data-now-detail] [data-rh-head]', bar: '#outsideRoot [data-now-detail] [data-rh-bar]', zone: '#outsideRoot [data-now-detail] .nd', para: '#outsideRoot [data-now-detail] [data-nd-prose] p', hidden: '#outsideRoot [data-now-detail] [data-rh-head] .nd-top' },
  reading: { head: '#readingView [data-rd-detail] [data-rh-head]', bar: null, zone: '#readingView [data-rd-detail] .rd-zone', para: '#readingView [data-rd-prose] p', hidden: '#readingView [data-rd-detail] [data-rh-head] .ds-doc-top' },
};
// 머리가 붙어야 할 자리(화면 위에서 몇 px): 칸 안 스크롤(오른쪽 칸)이면 그 칸 맨 위, 화면 전체 스크롤이면 맨 위 줄 아래(--kptu-stick-top, 폰 0).
const stuckTop = (page, sel) => page.evaluate(s => {
  const head = document.querySelector(s);
  for (let n = head.parentElement; n; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n.getBoundingClientRect().top;
  }
  return parseFloat(getComputedStyle(document.getElementById('appView')).getPropertyValue('--kptu-stick-top')) || 0;
}, sel);
// 스크롤: 칸 안 스크롤이 있으면 그 칸, 없으면 화면. 폰(손가락)·PC(휠) 모두 같은 스크롤 이벤트가 난다 — PC는 진짜 휠로 민다.
async function scrollBy(page, sel, dy, { wheel = false } = {}) {
  if (wheel) {
    // 휠은 오른쪽 글 칸 한가운데 위에서 돌린다(두 칸 폭 — 글 칸은 화면 오른쪽 2/3).
    const x = 900;
    await page.mouse.move(x, 450);
    await page.mouse.wheel(0, dy);
  } else await page.evaluate(d => window.scrollBy(0, d), dy);
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(260); // 보임·숨김 바뀜(0.15초) 뒤
}
const off = (page, zone) => page.locator(zone).evaluate(z => z.hasAttribute('data-rh-off'));
const stuck = (page, zone) => page.locator(zone).evaluate(z => z.hasAttribute('data-rh-stuck'));
const topOf = (page, sel) => page.locator(sel).first().evaluate(e => e.getBoundingClientRect().top);

async function scenario(page, kind, { wheel }) {
  const S = SPOT[kind], head = page.locator(S.head), first = page.locator(S.para).first();
  await expect(head).toBeVisible();
  const home = await topOf(page, S.head);
  expect(await stuck(page, S.zone)).toBe(false);
  // 아래로 밀면: 머리는 지금처럼 사라진다(붙은 채 보이지 않는다).
  await scrollBy(page, S.para, 900, { wheel });
  await scrollBy(page, S.para, 300, { wheel });
  expect(await stuck(page, S.zone)).toBe(true);
  expect(await off(page, S.zone)).toBe(true);
  await expect(head).toBeHidden();
  // 작게 흔드는 스크롤(문턱 아래)에는 반응하지 않는다.
  await scrollBy(page, S.para, -12, { wheel });
  await scrollBy(page, S.para, 6, { wheel });
  await scrollBy(page, S.para, -12, { wheel });
  expect(await off(page, S.zone)).toBe(true);
  await expect(head).toBeHidden();
  // 위로 조금 밀면 머리가 화면 맨 위에 붙어 다시 보인다. 글은 그 스크롤 만큼만 움직이고 머리 때문에 밀리지 않는다.
  const before = await topOf(page, S.para);
  const want = await stuckTop(page, S.head);
  await scrollBy(page, S.para, -90, { wheel });
  await expect(head).toBeVisible();
  expect(await off(page, S.zone)).toBe(false);
  const at = await topOf(page, S.head);
  expect(Math.abs(at - want)).toBeLessThanOrEqual(1.5);
  const moved = (await topOf(page, S.para)) - before;
  expect(Math.abs(moved - 90)).toBeLessThanOrEqual(2); // 위로 90 밀었으니 글이 정확히 90 내려온다(머리가 글을 밀지 않음)
  // 원문 막대(읽을 거리·추천): 머리 바로 아래에 붙고, 붙은 채로도 단추([복사])가 눌린다.
  if (S.bar) {
    const bar = page.locator(S.bar);
    await expect(bar).toBeVisible();
    const hb = await page.locator(S.head).evaluate(e => e.getBoundingClientRect().bottom);
    expect(Math.abs((await topOf(page, S.bar)) - hb)).toBeLessThanOrEqual(1.5);
    await bar.locator('[data-nd-copy]').click();
    await expect.poll(() => page.evaluate(() => window.__copied.length)).toBeGreaterThan(0);
  }
  // 다시 아래로 밀면 숨는다.
  await scrollBy(page, S.para, 200, { wheel });
  expect(await off(page, S.zone)).toBe(true);
  await expect(head).toBeHidden();
  // 위로 다시 조금 밀어 보인 상태에서 글을 고르면 머리는 비켜 준다(고른 글 줄과 겹치지 않게).
  await scrollBy(page, S.para, -90, { wheel });
  await expect(head).toBeVisible();
  await page.evaluate(sel => {
    const p = document.querySelectorAll(sel)[10];
    const r = document.createRange(); r.selectNodeContents(p.firstChild);
    const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  }, S.para);
  await expect.poll(() => off(page, S.zone)).toBe(true);
  await page.evaluate(() => getSelection().removeAllRanges());
  // 맨 위까지 올라가면 원래 자리, 늘 보인다.
  await scrollBy(page, S.para, -20000, { wheel });
  await expect(head).toBeVisible();
  expect(await stuck(page, S.zone)).toBe(false);
  expect(await off(page, S.zone)).toBe(false);
  expect(Math.abs((await topOf(page, S.head)) - home)).toBeLessThanOrEqual(1.5);
  expect(await first.isVisible()).toBe(true);
}

test.describe('폰 412 손가락', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('RH1 읽을 거리·추천 글 화면: 위로 밀면 머리·원문 막대가 맨 위에 붙어 다시 보임', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page, 412);
    await openOutside(page, 412);
    await scenario(page, 'outside', { wheel: false });
    expect(errors).toEqual([]);
  });
  test('RH1 저장한 글 화면: 같은 동작', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page, 412);
    await openReading(page);
    await scenario(page, 'reading', { wheel: false });
    expect(errors).toEqual([]);
  });
});

test.describe('PC 1280 휠', () => {
  test('RH1 읽을 거리·추천 글 화면: 위로 밀면 머리·원문 막대가 오른쪽 칸 맨 위에 붙어 다시 보임', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page, 1280);
    await openOutside(page, 1280);
    await scenario(page, 'outside', { wheel: true });
    expect(errors).toEqual([]);
  });
  test('RH1 저장한 글 화면: 같은 동작', async ({ page }) => {
    test.setTimeout(120000);
    const errors = await start(page, 1280);
    await openReading(page);
    await scenario(page, 'reading', { wheel: true });
    expect(errors).toEqual([]);
  });
});

// RH5(2026-12-20 사용자 요청 "너무 길어, 영문 제목은 안 보여줘도 돼"): 위로 밀어 다시 나온 머리는 제목 한 줄·원제 없음. 제자리는 그대로, 글은 움직이지 않고 빈 띠도 없다.
for (const width of [412, 1280]) test.describe(`RH5 ${width}`, () => {
  if (width === 412) test.use({ hasTouch: true, isMobile: true });
  test(`RH5 번역 글: 다시 나온 머리는 제목 한 줄·원제 없음, 맨 위는 그대로 (${width})`, async ({ page }) => {
    test.setTimeout(90000);
    const keep = { ...post }, wheel = width === 1280;
    Object.assign(post, { lang: 'en', title: 'An imaginary and rather long English headline about an imaginary convention that takes two lines', title_ko: '가상 협약에 관한 가상 소식을 전하는 꽤 긴 한국어 제목이라서 좁은 화면과 넓은 화면 어디서든 두 줄이 되도록 일부러 더 길게 적어 둔 가상 제목이며 여기서 끝납니다' });
    try {
      const errors = await start(page, width);
      await openOutside(page, width);
      const S = SPOT.outside, zone = page.locator(S.zone), title = zone.locator('.nd-title'), orig = zone.locator('.nd-orig');
      const box = sel => page.locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; });
      const line = await title.evaluate(e => parseFloat(getComputedStyle(e).lineHeight));
      await expect(orig).toBeVisible();
      const full = (await box(S.head)).h;
      expect((await title.evaluate(e => e.getBoundingClientRect().height))).toBeGreaterThan(line * 1.5);
      const height = () => page.locator(S.head).evaluate(e => { for (let n = e.parentElement; n; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight + 1) return n.scrollHeight; } return document.documentElement.scrollHeight; });
      const long = await height();
      await scrollBy(page, S.para, 900, { wheel });
      await scrollBy(page, S.para, 300, { wheel });
      const before = await topOf(page, S.para);
      await scrollBy(page, S.para, -90, { wheel });
      await expect(page.locator(S.head)).toBeVisible();
      await expect(orig).toBeHidden();
      expect(await title.evaluate(e => e.getBoundingClientRect().height)).toBeLessThan(line * 1.2);
      expect((await box(S.head)).h).toBeLessThan(full - line);
      expect(Math.abs((await topOf(page, S.para)) - before - 90)).toBeLessThanOrEqual(2);
      expect(Math.abs((await height()) - long)).toBeLessThanOrEqual(1);
      expect(Math.abs((await box(S.bar)).top - (await box(S.head)).bottom)).toBeLessThanOrEqual(1.5);
      if (process.env.CAPTURE_DIR) await page.screenshot({ path: `${process.env.CAPTURE_DIR}/read-head-${width}.png` });
      // 맨 위로 조금씩 올라가는 내내 머리와 원문 칸 사이에 빈 띠가 없고, 글은 민 만큼만 움직인다.
      await scrollBy(page, S.para, -900, { wheel });
      for (let i = 0; i < 12; i++) {
        const at = await topOf(page, S.para), y = await box(S.head), sec = await box('#outsideRoot [data-now-detail] [data-nd-body]');
        expect(sec.top - y.bottom, `빈 띠 ${i}`).toBeLessThanOrEqual(8);
        await scrollBy(page, S.para, -20, { wheel });
        const moved = (await topOf(page, S.para)) - at;
        expect(moved, `글 움직임 ${i}`).toBeGreaterThanOrEqual(-1); expect(moved, `글 움직임 ${i}`).toBeLessThanOrEqual(21);
      }
      await scrollBy(page, S.para, -20000, { wheel });
      await expect(orig).toBeVisible();
      expect(Math.abs((await box(S.head)).h - full)).toBeLessThanOrEqual(1);
      expect(errors).toEqual([]);
    } finally { Object.assign(post, keep); }
  });
});
