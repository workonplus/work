import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { noticeText } from './helpers/small-notice.mjs';
import {screenFind} from './helpers/screen-find.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { clickSheetSub, clickView } from './helpers/shell-navigation.mjs';
import { MARKS_BOX } from './helpers/note-view.mjs';
// S53-5 NEWS-밑줄모으기(시안 docs/design/mockups/news-highlights.html #2090): 원문에서 글을 고르면(끌기·⋯ [모두 선택]) 하단바 위 줄
// [밑줄 저장][노트로][복사][공유] ✕. [밑줄 저장] → 노란 밑줄(누르면 메모·노트로·복사·지우기) → News [밑줄] 탭에 모임(찾기 칸이 밑줄 글도 찾음, 누르면 그 글로).
// V89-HL2(결정 G): 줄은 [형광펜 여덟 색][메모][⋯ 복사·공유·노트로]로 바뀌고 [밑줄 저장]은 없앴다. 지금까지 저장한 밑줄(서버 줄)은 그대로 —
// 이 시험은 저장해 둔 밑줄 한 줄을 서버에 두고, 글 안 노란 칠·밑줄 메뉴·[밑줄] 탭이 그대로인지 본다(새 줄 동작은 read-highlight-memo.spec.mjs).
// 서버는 흉내(app_news_highlights·app_notes 넣기만 적어 둠), 글은 모두 가상.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const EN = 'a2000000-0000-4000-8000-000000000001', KO = 'a2000000-0000-4000-8000-000000000002';
const QUOTE = '권력의 냉소를 받아들이지 않는다.';
const QUOTE_LINE = '첫 문장이 여기 있어요. ' + QUOTE + ' 끝 문장이에요.';
const post = (id, extra) => ({ id, source_key: 'kctu', kind: 'statement', lang: 'ko', title: '가상 글 ' + id.slice(-1), title_ko: null, url: 'https://nodong.org/statement/' + id.slice(-1), published_at: '2026-10-06T00:30:00Z', fetched_at: '2026-10-06T00:40:00Z', summary_ko: '가상 요약.', key_sentences: [], has_body: true, author: null, body_ko: null, ...extra });
const BLOCKS = [{ t: 'p', text: 'First fake paragraph.' }];
const KO_TEXT = '가짜 첫 문단.';
const DETAIL = { level: 'full', summary: '가상 상세 요약.', key_sentences: [], relevance: null, implications: { kptu: '가상 시사점.', labor: '' }, related: [], generated_at: '2026-10-06T01:00:00Z', context_at: null };
const SOURCES = [{ key: 'kctu', name: '민주노총', group: 'labor', lang: 'ko' }, { key: 'jacobin', name: 'Jacobin', group: 'foreign', lang: 'en' }];

async function server(page) {
  const s = { calls: [], translate: [], hl: [], hlPosts: [], notes: [], made: [], oneGate: null, oneAsked: 0 };
  s.trGate = new Promise(r => { s.trRelease = r; });
  const POSTS = [post(EN, { source_key: 'jacobin', kind: 'article', lang: 'en', title: 'A fake strike wave', title_ko: '가상 파업 물결', url: 'https://jacobin.com/2026/10/fake', has_body: false, published_at: '2026-10-06T00:35:00Z' }), post(KO)];
  await page.route('https://img.example.org/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>' }));
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const body = req.postDataJSON?.() ?? null;
    if (p === '/functions/v1/outside-feed') {
      if (u.searchParams.get('action') === 'translate') {
        s.translate.push({ body, auth: req.headers().authorization || '' });
        await s.trGate;
        const it = POSTS.find(x => x.id === body.id);
        if (it.body_ko) return ok({ ok: true, status: 'stored' });
        it.body_ko = KO_TEXT;
        return ok({ ok: true, status: 'translated', engine: 'google' });
      }
      return ok({ ok: true, sources: SOURCES });
    }
    if (p === '/functions/v1/news-feed') { s.calls.push('news-feed' + u.search); return ok({ ok: true, sources: [], limits: {} }); }
    if (p === '/functions/v1/ai-assist') {
      if (body?.kind !== 'now_detail') return ok({ ok: true, ran: false, added: 0 });
      return ok({ ok: true, kind: 'now_detail', detail: DETAIL, stale: false });
    }
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    if (table) s.calls.push(table + decodeURIComponent(u.search));
    if (table === 'app_outside_articles') { const id = (u.searchParams.get('id') || '').replace(/^eq\./, ''); if (id && s.oneGate) { s.oneAsked++; await s.oneGate; } return ok(id ? POSTS.filter(x => x.id === id) : POSTS); }
    if (table === 'app_outside_article_bodies') { const id = (u.searchParams.get('article_id') || '').replace(/^eq\./, ''); return ok(id === EN || id === KO ? [{ state: 'ok', reason: null, blocks: id === EN ? BLOCKS : [{ t: 'p', text: QUOTE_LINE }] }] : []); }
    if (table === 'app_news_highlights') {
      if (method === 'POST') { const row = { ...body, id: 'b3000000-0000-4000-8000-00000000000' + (s.hl.length + 1), created_at: '2026-11-08T01:0' + s.hl.length + ':00Z', updated_at: '2026-11-08T01:00:00Z' }; s.hlPosts.push(body); s.hl.unshift(row); return ok([row], 201); }
      if (method === 'PATCH') { const id = (u.searchParams.get('id') || '').replace(/^eq\./, ''); const h = s.hl.find(x => x.id === id); if (h) Object.assign(h, body); return ok(h ? [h] : []); }
      if (method === 'DELETE') { const id = (u.searchParams.get('id') || '').replace(/^eq\./, ''); s.hl = s.hl.filter(x => x.id !== id); return route.fulfill({ status: 204 }); }
      return ok(s.hl);
    }
    if (table === 'app_notes' && method === 'POST') {
      s.notes.push(body);
      const made = { id: 'c3000000-0000-4000-8000-00000000000' + s.notes.length, workspace_id: 'w', kind: 'note', title: body.title, raw_text: body.raw_text, metadata: body.metadata || {}, attachments: [], created_at: '2026-11-08T01:00:00Z', updated_at: '2026-11-08T01:00:00Z', archived_at: null, deleted_at: null };
      s.made.unshift(made); return ok([made], 201);
    }
    if (table === 'app_notes' && method === 'GET') return ok((u.searchParams.get('offset') || '0') === '0' ? s.made : []); // 만든 노트가 노트 화면에서 열리게
    if (table === 'app_outside_reads' || table === 'app_feed_reads') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table === 'app_outside_sources') return ok(SOURCES.map(x => ({ source_key: x.key, enabled: true, last_ok_at: '2026-10-05T09:07:00Z', last_error: null })));
    if (table === 'app_outside_seen') return ok([{ seen_at: '2026-10-06T00:00:00Z' }]);
    if (table === 'app_now_signals' || table === 'app_outside_now_signals') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table.startsWith('app_now_') || table.startsWith('app_news_') || table.startsWith('app_outside_') || table === 'app_notes') return ok([]);
    return route.fallback();
  });
  return s;
}
async function start(page, width, { seed = [] } = {}) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  // 클립보드·공유 창은 흉내(폰 앱·브라우저마다 다름): 넣은 글·넘긴 것만 적어 둔다.
  await page.addInitScript(() => {
    window.__copied = []; window.__shared = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied.push(t); }, write: async () => {} } });
    Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: async d => { window.__shared.push(d); } });
  });
  await openHome(page);
  const s = await server(page);
  s.hl.push(...seed);
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 → 읽을 거리
  } else await clickView(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 = 첫 하위 [읽을 거리](좁은 PC 칸에서는 하위 줄 [읽을 거리]가 칸 머리와 같은 곳이라 안 보임)
  await expect(page.locator('#outsideView')).toBeVisible();
  await pickNowGroup(page, 'movement');
  // S63-11: 국제(Jacobin) 글은 아래 접힌 '국제' 묶음 — 펼쳐서 두 줄 모두.
  await page.locator('#outsideRoot [data-os-list] details[data-os-intl] > summary').click();
  await expect(page.locator('#outsideRoot [data-os-list] [data-nw-key]')).toHaveCount(2);
  return { errors, s };
}
const root = page => page.locator('#outsideRoot');
const nd = page => root(page).locator('[data-now-detail] .nd');
const open = (page, id) => root(page).locator(`[data-os-list] [data-nw-key="outside:${id}"] .now-open`).click();


// V89-HL2 전에 [밑줄 저장]으로 남은 밑줄 한 줄(모양 칸 비움 — 서버에 그대로 남아 있는 자료).
const OLD_LINE = { id: 'b3000000-0000-4000-8000-000000000001', workspace_id: 'w', source_type: 'outside', source_id: KO, quote: QUOTE, quote_prefix: '첫 문장이 여기 있어요. ', quote_suffix: ' 끝 문장이에요.', memo: null,
  source_title: '가상 글 2', source_media: SOURCES[0].name, source_date: '2026-10-06T00:30:00Z', source_url: post(KO).url, mark_kind: null, mark_color: null, created_at: '2026-11-08T01:00:00Z', updated_at: '2026-11-08T01:00:00Z' };
const copied = page => page.evaluate(() => window.__copied.at(-1) ?? null);
const bar = page => page.locator('div[data-hl-bar]');
const noteScreenReady = page => page.waitForFunction(() => window.KPTUViewLoader.isLoaded('basket'));
// 원문 글자 일부를 고른다(손가락으로 끈 것과 같은 선택 — 폰 기본 메뉴는 브라우저 몫이라 여기서는 보지 않는다).
const pick = (page, text) => page.evaluate(t => {
  const p = document.querySelector('#outsideRoot [data-now-detail] [data-nd-prose] p'), w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  let node = w.nextNode(); while (node && !node.data.includes(t)) node = w.nextNode(); // 칠한 글(mark) 안 글자도 찾는다
  const i = node.data.indexOf(t), r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + t.length);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}, text);

for (const width of [412, 1440]) {
  test(`원문 선택 줄 · 저장해 둔 밑줄 · [밑줄] 탭 ${width}`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors, s } = await start(page, width, { seed: [OLD_LINE] });
    await open(page, KO);
    const d = nd(page);
    await expect(d.locator('[data-nd-prose] p').first()).toHaveText(QUOTE_LINE);

    // ⋯ [모두 선택] 뒤에도 줄이 떠서 복사·공유가 된다(11/08 09:56 고장). V89-HL2: 복사·공유·노트로는 줄의 ⋯ 안.
    await d.locator('[data-nd-ob-more]').click();
    await page.locator('#ndObMenu').getByRole('button', { name: '모두 선택' }).click();
    await expect(bar(page)).toBeVisible();
    await expect(bar(page).locator('.ui-swatch')).toHaveCount(8);
    await expect(bar(page).getByRole('button', { name: '밑줄 저장' })).toHaveCount(0);
    await bar(page).getByRole('button', { name: '선택한 글 메뉴' }).click();
    await expect(bar(page).locator('.hl-bar-more button:visible')).toHaveText(['복사', '공유', '노트로']);
    await bar(page).getByRole('button', { name: '복사' }).click();
    await expect.poll(() => copied(page)).toContain(QUOTE_LINE);
    expect(await copied(page)).toContain('https://nodong.org/statement/2');
    await expect(bar(page)).toBeHidden();
    // 줄은 하단바 위(폰), 화면 밖으로 넘치지 않는다.
    await pick(page, QUOTE);
    await expect(bar(page)).toBeVisible();
    const bb = await bar(page).boundingBox();
    expect(bb.x).toBeGreaterThanOrEqual(0); expect(bb.x + bb.width).toBeLessThanOrEqual(width + 1);
    if (width <= 760) { const tabs = await page.locator('.mobile-tabs').boundingBox(); if (tabs) expect(bb.y + bb.height).toBeLessThanOrEqual(tabs.y + 1); }
    await bar(page).getByRole('button', { name: '선택한 글 메뉴' }).click();
    await bar(page).getByRole('button', { name: '공유' }).click();
    await expect.poll(() => page.evaluate(() => window.__shared.length)).toBe(1);
    expect((await page.evaluate(() => window.__shared[0])).text).toContain(QUOTE);

    // 저장해 둔 밑줄(옛 [밑줄 저장] 줄)은 글 안에 노란 형광으로 그대로 보인다(V89-HL2 결정 G — 자료 보존).
    const mark = d.locator('[data-nd-prose] mark.hl-mark');
    await expect(mark).toHaveText(QUOTE);
    await expect(mark).not.toHaveClass(/hl-pen/);
    expect(await mark.evaluate(m => getComputedStyle(m).backgroundColor)).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    await expect(d.locator('[data-nd-prose] p').first()).toHaveText(QUOTE_LINE);
    expect(s.hlPosts).toEqual([]);

    // 밑줄을 누르면 작은 메뉴 → [노트로] = 고른 글 + 출처. (공유 창 뒤 고른 글이 남아 있으면 메뉴 대신 고르기를 이어 가므로 먼저 푼다.)
    await page.evaluate(() => getSelection().removeAllRanges());
    await mark.click();
    const menu = page.locator('#hlMarkMenu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('button')).toHaveText(['댓글 달기', '노트로 이어 쓰기', '연결하기', '복사', '삭제']);
    await menu.getByRole('button', { name: '노트로 이어 쓰기' }).click();
    await expect.poll(() => s.notes.length).toBe(1);
    expect(s.notes[0].raw_text).toContain('> ' + QUOTE);
    expect(s.notes[0].raw_text).toContain('민주노총');
    expect(s.notes[0].raw_text).toContain('https://nodong.org/statement/2');
    expect(s.notes[0].metadata).toBeUndefined();

    // [밑줄] 탭: 새 것이 위, 글·매체·제목. 찾기 칸이 밑줄 글도 찾는다. 누르면 그 글의 그 자리.
    // [노트로 이어 쓰기]는 저장·연결 뒤 만든 노트를 연다(요청 4325). 노트가 열린 것을 본 뒤에 뒤로: 서버에 노트가 생긴 것만 보고 뒤로 가면
    // 화면이 옮겨 가기 전이냐 뒤냐에 따라 뒤로 한 번이 목록이 되기도, 글이 되기도 했다(글에서는 아래 막대가 없다).
    // PC는 이 시험에서 노트 화면에 처음 가므로 그 화면 프로그램을 받은 다음에 옮겨 간다.
    await noteScreenReady(page);
    await expect(page.locator('#basketView [data-basket-read-text]')).toContainText(QUOTE);
    await page.goBack(); // 뒤로 한 번 = 누르던 글
    await expect(mark).toBeVisible();
    if (width <= 760) { await page.goBack(); await expect(nd(page)).toBeHidden(); } // 폰: 한 번 더 = 목록(막대가 보이는 곳)
    // RTB2(2026-12-10): 옛 [밑줄] 탭은 [노트] 안 [밑줄·메모] 칸(MENU125b).
    await page.locator('[data-read-bar-item="marks"]:visible').click();
    const rows = page.locator(MARKS_BOX + ' [data-nh-row]');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(QUOTE);
    await expect(rows.first()).toContainText('가상 글 2');
    await (await screenFind(page)).fill('없는 말');
    await expect(rows).toHaveCount(0);
    await (await screenFind(page)).fill('냉소');
    await expect(rows).toHaveCount(1);
    await (await screenFind(page)).fill('');
    await rows.first().locator('[data-nh-open]').click();
    await expect(nd(page).locator('[data-nd-prose] mark.hl-mark')).toHaveText(QUOTE);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

// 노트에서 글로 되돌아오면 글이 바로 보이고, 주소의 글을 한 번 더 읽는다. 그 답이 오기 전에 뒤로 한 번 더 눌러 목록에 갔으면, 늦게 온 답이 방금 닫은 글을 다시 열지 않는다.
test('글로 되돌아온 직후 뒤로 한 번 더 = 목록, 늦게 온 글이 다시 열리지 않음 412', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, s } = await start(page, 412, { seed: [OLD_LINE] });
  await open(page, KO);
  await nd(page).locator('[data-nd-prose] mark.hl-mark').click();
  await page.locator('#hlMarkMenu').getByRole('button', { name: '노트로 이어 쓰기' }).click();
  await noteScreenReady(page);
  await expect(page.locator('#basketView [data-basket-read-text]')).toContainText(QUOTE);
  let release; s.oneGate = new Promise(r => { release = r; });
  await page.goBack();
  await expect(nd(page)).toBeVisible();
  await expect.poll(() => s.oneAsked).toBeGreaterThan(0); // 글 다시 읽기가 아직 답을 못 받은 때
  await page.goBack();
  await expect(nd(page)).toBeHidden();
  const answered = page.waitForResponse(r => r.url().includes('/app_outside_articles') && new URL(r.url()).searchParams.has('id'));
  release(); await (await answered).finished();
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); // 답을 받은 화면이 그려진 뒤
  await expect(nd(page)).toBeHidden();
  await expect(page.locator('[data-read-bar-item="marks"]:visible')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('item')).toBeNull();
  expect(errors).toEqual([]);
});

// S61-38 UI-선택줄글아래(11/13) → S70-16 UI-고른글메뉴(11/25 09:51 사용자 "이 메뉴가 글을 가리지 않는 곳에 뜨게", 사진: 바로 아래 줄이 다음 줄 글을 가림)로 바뀜:
// 줄은 고른 글과 바로 앞뒤 줄을 가리지 않는다. S70-80(11/26): 옛 '글 칸 옆 여백'은 두 칸 보기에서 목록 칸 위에 떠서 없앴다 —
// PC는 고른 글 위(한 줄 띄움) → 아래(한 줄 띄움), 폰은 아래(한 줄 + 손잡이 자리) → 위.
// 스크롤해도 가리지 않는다. 어느 폭에서도 화면·하단바 밖으로 안 나간다. (자리 계산은 select-bar-place-model.mjs, 기준표 docs/design/standard-interactions.md G1)
const selBox = page => page.evaluate(() => { const r = getSelection().getRangeAt(0).getClientRects(), a = [...r].filter(x => x.width && x.height); return { top: Math.min(...a.map(x => x.top)), bottom: Math.max(...a.map(x => x.bottom)), left: Math.min(...a.map(x => x.left)), right: Math.max(...a.map(x => x.right)) }; });
const lineOf = p => p.evaluate(el => parseFloat(getComputedStyle(el).lineHeight) || 20);
// 고른 글 상자를 위아래 한 줄씩 넓힌 상자와 겹치지 않는가.
const clear = (bb, s, line) => !(bb.x < s.right && s.left < bb.x + bb.width && bb.y < s.bottom + line && s.top - line < bb.y + bb.height);
async function barInWindow(page, bb, width) {
  expect(bb.x).toBeGreaterThanOrEqual(0); expect(bb.x + bb.width).toBeLessThanOrEqual(width + 1); expect(bb.y).toBeGreaterThanOrEqual(0);
  const tabs = width <= 760 ? await page.locator('.mobile-tabs').boundingBox() : null;
  if (tabs) expect(bb.y + bb.height).toBeLessThanOrEqual(tabs.y + 1);
}
for (const width of [412, 760, 1280]) {
  test(`고른 글 줄은 고른 글·앞뒤 줄을 가리지 않음 ${width}`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors } = await start(page, width);
    await open(page, KO);
    const p = nd(page).locator('[data-nd-prose] p').first();
    await expect(p).toHaveText(QUOTE_LINE);
    await p.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const line = await lineOf(p);
    await pick(page, QUOTE);
    await expect(bar(page)).toBeVisible();
    await expect(bar(page)).toHaveAttribute('data-anchor-side', width <= 760 ? 'bottom' : 'top'); // 폰: 고른 글 아래, PC: 고른 글 위
    let s = await selBox(page), bb = await bar(page).boundingBox();
    expect(clear(bb, s, line)).toBe(true);
    await barInWindow(page, bb, width);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/center-${width}.png` });

    // 화면 아래쪽 글이어도 가리지 않음(고른 글을 화면 아래로 밀어 둔다: 원문 위 빈 칸을 늘림 — 시험에서만 쓰는 화면 조작).
    await p.evaluate(el => { const r = getSelection().getRangeAt(0).getBoundingClientRect(), tabs = document.querySelector('nav.mobile-tabs'), tb = tabs && getComputedStyle(tabs).display !== 'none' ? tabs.getBoundingClientRect().height : 0;
      el.style.marginTop = (parseFloat(getComputedStyle(el).marginTop) + (innerHeight - tb - 30) - r.bottom) + 'px'; el.style.marginBottom = '1500px'; });
    await pick(page, QUOTE);
    // 아래에 자리가 없으면(화면 아래쪽 글) 고른 글 위로 올린다.
    await expect(bar(page)).toHaveAttribute('data-anchor-side', 'top');
    s = await selBox(page); bb = await bar(page).boundingBox();
    expect(clear(bb, s, line)).toBe(true);
    await barInWindow(page, bb, width);

    // 스크롤해도 가리지 않는다.
    await p.evaluate(el => { let s = el.parentElement; while (s && !(s.scrollHeight > s.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(s).overflowY))) s = s.parentElement; (s || document.scrollingElement).scrollBy(0, 250); });
    await expect.poll(async () => clear(await bar(page).boundingBox(), await selBox(page), line)).toBe(true);
    await page.keyboard.press('Escape'); // V89-HL2: ✕ 대신 Esc(또는 줄 밖 누르기)
    await expect(bar(page)).toBeHidden();
    expect(errors).toEqual([]);
  });
}
test.describe('폰 손가락', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('고른 글 줄은 고른 글 아래 — 고른 글·선택 손잡이를 가리지 않음 412', async ({ page }) => {
    test.setTimeout(90000);
    const { errors } = await start(page, 412);
    await open(page, KO);
    const p = nd(page).locator('[data-nd-prose] p').first();
    await expect(p).toHaveText(QUOTE_LINE);
    await p.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const line = await lineOf(p);
    await pick(page, QUOTE);
    await expect(bar(page)).toBeVisible();
    await expect(bar(page)).toHaveAttribute('data-anchor-side', 'bottom');
    const s = await selBox(page), bb = await bar(page).boundingBox();
    expect(bb.y - s.bottom).toBeGreaterThanOrEqual(24 + line - 1); // 손잡이 자리(약 24px)와 다음 줄은 비운다
    expect(bb.y - s.bottom).toBeLessThanOrEqual(24 + line + 2); // 그러면서 고른 글 바로 아래
    await barInWindow(page, bb, 412);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/touch-412.png` });
    expect(errors).toEqual([]);
  });
});
