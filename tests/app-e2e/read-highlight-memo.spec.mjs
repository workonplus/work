import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { noticeText } from './helpers/small-notice.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { clickSheetSub, clickView } from './helpers/shell-navigation.mjs';
// V89-HL2 읽기 형광펜·메모 ①(사용자 결정 2026-12-08, 결정 G, 시안 docs/design/approved/read-highlight-memo-bookmark.html 1-가).
// 실제 앱 CSS로 띄운 읽을 거리 글에서:
//  ① 폰 412(손가락 기기): 글을 고르면 뜨는 줄 = 한 줄 [형광펜 여덟 색][메모][⋯], 폭 380px 안. [밑줄 저장]·✕·'선택한 글' 글자는 없다.
//  ② 색 칠하기(진한 색 포함) → 서버에 그 색, 글 안에 그 색. 다시 불러온 뒤에도 그대로. 칠한 곳을 고르면 ⋯ [삭제] → 지움.
//  ③ [메모] → 한 줄 입력 → 메모 표(app_memos)에 고른 글 사본과 함께, 같은 곳이 마지막 색으로 칠해지고 문단 아래 메모 한 줄(길면 …, 누르면 펼침).
//     다시 불러온 뒤에도 문단 아래 그대로. 메모 글자는 글 칸 글자에 섞이지 않는다(칠한 자리 계산이 그대로).
//  ④ 서버가 새 세 색을 아직 거절하면(DB 적용 전) 깨지지 않고 한 줄 안내만, 옛 다섯 색은 그대로 된다.
//  ⑤ V90-HL3(시안 1-가 대조): 색 칸은 동그라미(20px), 줄 높이 34px(누르는 범위 위아래 44px), 진한 네 색은 옅은 넷보다 확실히 진하고(진한 노랑 자리 = 서버 이름 orange),
//     칠한 글 배경 여덟 색은 서로 다르다. 칠한 곳을 ⋯ [삭제]하면 그 칠에 단 메모도 함께 지우고(다른 문단 메모는 그대로), 알림 [되돌리기]로 형광·메모를 함께 되살린다.
//  ⑥ PC 1280: 같은 한 줄, ⋯ 안 = 복사·공유·노트로, Esc로 목록 → 줄 차례로 닫힘.
// 서버는 흉내(app_news_highlights·app_memos만 기억), 글은 모두 가상.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const KO = 'a2000000-0000-4000-8000-000000000002';
const QUOTE = '권력의 냉소를 받아들이지 않는다.';
const QUOTE_LINE = '첫 문장이 여기 있어요. ' + QUOTE + ' 끝 문장이에요.';
const SECOND = '둘째 문단도 가상의 글이에요. 여기에는 다른 이야기가 이어져요.';
const LONG_MEMO = '다음 모임 때 다시 확인하기 — 회의 시간을 늦추자는 의견과 장소를 돌아가며 정하자는 의견을 함께 적어 두기';
const post = { id: KO, source_key: 'ex-a', kind: 'statement', lang: 'ko', title: '가상 글 2', title_ko: null, url: 'https://example.org/statement/2', published_at: '2026-10-06T00:30:00Z', fetched_at: '2026-10-06T00:40:00Z', summary_ko: '가상 요약.', key_sentences: [], has_body: true, author: null, body_ko: null };
const SOURCES = [{ key: 'ex-a', name: '가상매체', group: 'labor', lang: 'ko' }];
const DETAIL = { level: 'full', summary: '가상 상세 요약.', key_sentences: [], relevance: null, implications: { kptu: '가상 시사점.', labor: '' }, related: [], generated_at: '2026-10-06T01:00:00Z', context_at: null };

async function server(page, { refuseNew = false } = {}) {
  const s = { hl: [], hlPosts: [], hlDeletes: [], memos: [], memoPosts: [], memoDeletes: [], memoPatches: [], refuseNew };
  let n = 0;
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const body = req.postDataJSON?.() ?? null;
    const idOf = () => (u.searchParams.get('id') || '').replace(/^eq\./, '');
    if (p === '/functions/v1/outside-feed') return ok({ ok: true, sources: SOURCES });
    if (p === '/functions/v1/news-feed') return ok({ ok: true, sources: [], limits: {} });
    if (p === '/functions/v1/ai-assist') return body?.kind === 'now_detail' ? ok({ ok: true, kind: 'now_detail', detail: DETAIL, stale: false }) : ok({ ok: true, ran: false, added: 0 });
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    if (table === 'app_outside_articles') return ok([post]);
    if (table === 'app_outside_article_bodies') return ok([{ state: 'ok', reason: null, blocks: [{ t: 'p', text: QUOTE_LINE }, { t: 'p', text: SECOND }] }]);
    if (table === 'app_news_highlights') {
      const tooNew = c => s.refuseNew && /^deep_/.test(c || '');
      if (method === 'POST') {
        if (tooNew(body.mark_color)) return ok({ code: '23514', message: 'new row violates check constraint "app_news_highlights_mark_check"' }, 400);
        const row = { ...body, id: 'b3000000-0000-4000-8000-0000000000' + String(++n).padStart(2, '0'), created_at: `2026-12-08T01:${String(n).padStart(2, '0')}:00Z`, updated_at: `2026-12-08T01:${String(n).padStart(2, '0')}:00Z` };
        s.hlPosts.push(body); s.hl.unshift(row); return ok([row], 201);
      }
      if (method === 'PATCH') { if (tooNew(body.mark_color)) return ok({ code: '23514' }, 400); const h = s.hl.find(x => x.id === idOf()); if (h) Object.assign(h, body); return ok(h ? [h] : []); }
      if (method === 'DELETE') { s.hlDeletes.push(idOf()); s.hl = s.hl.filter(x => x.id !== idOf()); return route.fulfill({ status: 204 }); }
      return ok(s.hl);
    }
    if (table === 'app_memos') {
      if (method === 'POST') {
        const row = { id: 'c4000000-0000-4000-8000-0000000000' + String(++n).padStart(2, '0'), target_type: body.target_type, target_id: body.target_id, target_title: body.target_title ?? null, body: body.body, quote: body.quote ?? null, kind: body.kind ?? null, created_at: `2026-12-08T02:${String(n).padStart(2, '0')}:00Z`, updated_at: `2026-12-08T02:${String(n).padStart(2, '0')}:00Z` };
        s.memoPosts.push(body); s.memos.unshift(row); return ok([row], 201);
      }
      if (method === 'PATCH') { const m = s.memos.find(x => x.id === idOf()); s.memoPatches.push({ id: idOf(), ...body }); if (m) Object.assign(m, body); return ok(m ? [m] : []); }
      if (method === 'DELETE') { const id = idOf(), had = s.memos.some(m => m.id === id); if (had) s.memoDeletes.push(id); s.memos = s.memos.filter(m => m.id !== id); return ok(had ? [{ id }] : []); }
      return ok(s.memos);
    }
    if (table === 'app_outside_reads' || table === 'app_feed_reads') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table === 'app_outside_sources') return ok(SOURCES.map(x => ({ source_key: x.key, enabled: true, last_ok_at: '2026-10-05T09:07:00Z', last_error: null })));
    if (table === 'app_outside_seen') return ok([{ seen_at: '2026-10-06T00:00:00Z' }]);
    if (table === 'app_now_signals' || table === 'app_outside_now_signals') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table.startsWith('app_now_') || table.startsWith('app_news_') || table.startsWith('app_outside_') || table === 'app_notes' || table === 'app_note_comments') return ok([]);
    return route.fallback();
  });
  return s;
}
const root = page => page.locator('#outsideRoot');
const nd = page => root(page).locator('[data-now-detail] .nd');
const prose = page => nd(page).locator('[data-nd-prose]');
const bar = page => page.locator('div[data-hl-bar]');
async function openArticle(page, width) {
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, 'outside');
  } else await clickView(page, 'outside');
  await expect(page.locator('#outsideView')).toBeVisible();
  await pickNowGroup(page, 'movement');
  await root(page).locator(`[data-os-list] [data-nw-key="outside:${KO}"] .now-open`).click();
  await expect(prose(page).locator('p').first()).toHaveText(QUOTE_LINE);
}
async function start(page, width, opts) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => {
    window.__copied = []; window.__shared = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async t => { window.__copied.push(t); }, write: async () => {} } });
    Object.defineProperty(navigator, 'share', { configurable: true, writable: true, value: async d => { window.__shared.push(d); } });
  });
  await openHome(page);
  const s = await server(page, opts);
  await openArticle(page, width);
  return { errors, s };
}
// 손가락 기기에서 고르기: 글자 위를 실제 터치(touchstart·touchend)로 누른 뒤, 기기가 고르기 손잡이로 넓히는 것과 같은 고른 범위를 만든다
// (headless 브라우저는 길게 눌러 고르기 손잡이를 띄우지 않는다 — 고른 범위는 선택 API, 누르기는 진짜 터치 이벤트).
async function touchPick(page, text, { nth = 0 } = {}) {
  const spot = await page.evaluate(({ t, nth }) => {
    const ps = document.querySelectorAll('#outsideRoot [data-now-detail] [data-nd-prose] p');
    const walker = document.createTreeWalker(ps[nth], NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const i = node.data.indexOf(t);
      if (i < 0) continue;
      // 손가락은 칠하지 않은 글자 위(칠한 곳을 누르면 그 형광 메뉴가 열린다 — 고르기는 길게 누르기).
      const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1);
      const first = ps[nth].firstChild, fr = document.createRange(); fr.setStart(first.nodeType === 3 ? first : first.firstChild, 0); fr.setEnd(first.nodeType === 3 ? first : first.firstChild, 1);
      const b = (node.parentElement.closest('mark') ? fr : r).getClientRects()[0];
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    }
    return null;
  }, { t: text, nth });
  expect(spot).not.toBeNull();
  await page.touchscreen.tap(spot.x, spot.y);
  await page.evaluate(({ t, nth }) => {
    const ps = document.querySelectorAll('#outsideRoot [data-now-detail] [data-nd-prose] p');
    const walker = document.createTreeWalker(ps[nth], NodeFilter.SHOW_TEXT);
    let from = null, acc = '';
    const nodes = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
    const full = nodes.map(n => n.data).join(''), at = full.indexOf(t);
    const pos = k => { let a = 0; for (const n of nodes) { if (k <= a + n.data.length) return [n, k - a]; a += n.data.length; } return null; };
    from = pos(at); acc = pos(at + t.length);
    const r = document.createRange(); r.setStart(...from); r.setEnd(...acc);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, { t: text, nth });
  await expect(bar(page)).toBeVisible();
}
// 줄이 한 줄인가: 보이는 모든 칸의 세로 가운데가 같고, 줄 높이가 칸 하나 높이 안쪽.
async function oneLine(page) {
  return page.evaluate(() => {
    const b = document.querySelector('div[data-hl-bar]');
    const kids = [...b.querySelectorAll('.ui-swatch, :scope > .hl-bar-act')].filter(x => x.offsetParent && !x.closest('[hidden]'));
    const mids = kids.map(x => { const r = x.getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
    const r = b.getBoundingClientRect();
    return { count: kids.length, rows: new Set(mids.map(m => Math.round(m / 4))).size, spread: Math.max(...mids) - Math.min(...mids), width: r.width, height: r.height, right: r.right, left: r.left };
  });
}
// 다시 불러오기: 앱이 같은 글 상세를 다시 연다(주소에 남은 보기). 안 열렸으면 목록에서 다시 연다.
async function reload(page, width) {
  await page.reload();
  try { await expect(prose(page).locator('p').first()).toHaveText(QUOTE_LINE, { timeout: 15000 }); }
  catch { await openArticle(page, width); }
}
// 고른 글 [메모]로 메모 하나(그 자리 칠함).
async function leaveMemo(page, s, body) {
  const before = s.memoPosts.length;
  await touchPick(page, QUOTE);
  await bar(page).getByRole('button', { name: '댓글', exact: true }).tap();
  await page.locator('#kptuAskField').fill(body);
  await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).tap();
  await expect.poll(() => s.memoPosts.length).toBe(before + 1);
  await expect(prose(page).locator('mark.hl-mark')).toHaveCount(1);
  await page.evaluate(() => getSelection().removeAllRanges());
}
// 손가락 꾹 누르기(0.5초 넘게 움직이지 않고 → 뗌): CDP 터치로 누르고 기다렸다가 뗀다. 뜬 줄 메뉴(#rowMenu)를 돌려준다.
async function holdOpen(page, loc) {
  const b = await loc.boundingBox();
  const x = b.x + Math.min(b.width / 2, 40), y = b.y + b.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const menu = page.locator('#rowMenu');
  await expect(menu).toBeVisible();
  return menu;
}
const markBg = page => prose(page).locator('mark.hl-mark').first().evaluate(m => getComputedStyle(m).backgroundColor);

// V90-HL3 시안 1-가 대조: 동그라미·높이 34px·세로 누르는 범위 44px·진한 색이 확실히 진함.
async function expectSketchShape(page) {
  const m = await page.evaluate(() => {
    const b = document.querySelector('div[data-hl-bar]'), br = b.getBoundingClientRect();
    const sw = [...b.querySelectorAll('.ui-swatch')];
    const lum = css => { const c = css.match(/[\d.]+/g).map(Number).slice(0, 3).map(v => (/^color\(/.test(css) ? v * 255 : v)); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const fills = sw.map(x => x.querySelector('.ui-swatch-fill'));
    const round = fills.map(f => { const cs = getComputedStyle(f), r = f.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), radius: cs.borderTopLeftRadius }; });
    const lums = fills.map(f => lum(getComputedStyle(f).backgroundColor));
    // 누르는 범위: 줄 위·아래로 5px 벗어난 곳(34 → 44)에서도 그 색 단추가 눌린다. 세로 높이 계산.
    const hits = sw.map(x => { const r = x.getBoundingClientRect(), cx = r.left + r.width / 2; const up = document.elementFromPoint(cx, br.top - 4), down = document.elementFromPoint(cx, br.bottom + 4); return [up === x, down === x]; });
    return { height: br.height, round, lums, hits };
  });
  expect(m.height).toBeGreaterThanOrEqual(33); expect(m.height).toBeLessThanOrEqual(36); // 시안 34px
  for (const r of m.round) { expect(r.w).toBe(20); expect(r.h).toBe(20); expect(r.radius === '50%' || parseFloat(r.radius) >= 10).toBe(true); } // 동그라미
  for (let i = 0; i < 4; i++) expect(m.lums[i + 4]).toBeLessThan(m.lums[i] - 0.04); // 진한 칸이 옅은 칸보다 확실히 진함(노랑·초록·파랑·분홍 짝)
  for (const [up, down] of m.hits) { expect(up).toBe(true); expect(down).toBe(true); } // 세로 누르는 범위 44px
}
// 칠한 글 배경 여덟 색(색 이름마다)이 서로 다르다.
async function paintedBackgrounds(page) {
  return page.evaluate(() => ['yellow', 'green', 'blue', 'pink', 'orange', 'deep-green', 'deep-blue', 'deep-pink'].map(t => {
    const d = document.createElement('div'); d.style.background = `var(--kptu-hl-mark-${t})`; document.body.append(d);
    const c = getComputedStyle(d).backgroundColor; d.remove(); return c;
  }));
}

test.describe('폰 412 손가락', () => {
  test.use({ hasTouch: true, isMobile: true });
  test('한 줄 창(380px 안) · 진한 색 칠하기 · 다시 불러와도 그대로 · ⋯ 삭제', async ({ page }) => {
    test.setTimeout(120000);
    const { errors, s } = await start(page, 412);
    await touchPick(page, QUOTE);
    // 한 줄 = 모양 단추(형광펜 ↔ 밑줄) + 여덟 색 + [메모] + ⋯. 옛 [밑줄 저장]·✕·'선택한 글' 글자는 없다.
    await expect(bar(page).locator('.ui-swatch')).toHaveCount(8);
    await expect(bar(page).getByRole('button', { name: '댓글', exact: true })).toBeVisible();
    await expect(bar(page).getByRole('button', { name: '선택한 글 메뉴' })).toBeVisible();
    await expect(bar(page).getByRole('button', { name: '밑줄 저장' })).toHaveCount(0);
    await expect(bar(page).getByRole('button', { name: '선택 끝내기' })).toHaveCount(0);
    await expect(bar(page)).not.toContainText('선택한 글');
    const line = await oneLine(page);
    expect(line.count).toBe(11); // 모양 단추(요청 5559번) + 여덟 색 + [댓글] + ⋯
    expect(line.spread).toBeLessThanOrEqual(2);
    expect(line.width).toBeLessThanOrEqual(380);
    expect(line.height).toBeLessThanOrEqual(44);
    await expectSketchShape(page);
    expect(line.left).toBeGreaterThanOrEqual(0); expect(line.right).toBeLessThanOrEqual(412);
    const names = await bar(page).locator('.ui-swatch').evaluateAll(xs => xs.map(x => x.getAttribute('aria-label')));
    expect(names).toEqual(['형광펜 노랑', '형광펜 초록', '형광펜 파랑', '형광펜 분홍', '형광펜 진한 노랑', '형광펜 진한 초록', '형광펜 진한 파랑', '형광펜 진한 분홍']);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hl-bar-412.png` });

    // 진한 파랑을 손가락으로 누르면 그 색으로 칠한다(서버에 그 색, 글 안에 그 색).
    await bar(page).getByRole('button', { name: '형광펜 진한 파랑' }).tap();
    await expect.poll(() => s.hlPosts.length).toBe(1);
    expect(s.hlPosts[0]).toMatchObject({ source_type: 'outside', source_id: KO, quote: QUOTE, mark_kind: 'highlight', mark_color: 'deep_blue', memo: null });
    await expect(bar(page)).toBeHidden();
    const mark = prose(page).locator('mark.hl-mark');
    await expect(mark).toHaveText(QUOTE);
    await expect(mark).toHaveClass(/hl-c-deep-blue/);
    const deep = await markBg(page);
    expect(deep).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    await expect(prose(page).locator('p').first()).toHaveText(QUOTE_LINE); // 글자는 그대로

    // 다시 불러와도 그대로(서버 줄).
    await reload(page, 412);
    await expect(prose(page).locator('mark.hl-mark')).toHaveText(QUOTE);
    await expect(prose(page).locator('mark.hl-mark')).toHaveClass(/hl-c-deep-blue/);
    expect(await markBg(page)).toBe(deep);

    // 칠한 곳을 다시 고르면 ⋯ 안에 [삭제] → 지운다(되돌리기 알림).
    await touchPick(page, QUOTE);
    await expect(bar(page).getByRole('button', { name: '형광펜 진한 파랑' })).toHaveAttribute('aria-pressed', 'true');
    await bar(page).getByRole('button', { name: '선택한 글 메뉴' }).tap();
    const more = bar(page).locator('.hl-bar-more');
    await expect(more).toBeVisible();
    await expect(more.locator('button:visible')).toHaveText(['복사', '공유', '노트로', '삭제']);
    const mb = await more.boundingBox();
    expect(mb.x).toBeGreaterThanOrEqual(0); expect(mb.x + mb.width).toBeLessThanOrEqual(412);
    await more.getByRole('button', { name: '삭제' }).tap();
    await expect.poll(() => s.hlDeletes.length).toBe(1);
    await expect(prose(page).locator('mark.hl-mark')).toHaveCount(0);
    await expect.poll(() => noticeText(page)).toContain('형광펜을 삭제했어요');
    await reload(page, 412);
    await expect(prose(page).locator('mark.hl-mark')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('[메모] → 메모 표에 고른 글과 함께, 그 자리 칠함 + 문단 아래 한 줄(…, 누르면 고치는 칸에 전체), 다시 불러와도 그대로', async ({ page }) => {
    test.setTimeout(120000);
    const { errors, s } = await start(page, 412);
    await touchPick(page, QUOTE);
    await bar(page).getByRole('button', { name: '댓글', exact: true }).tap();
    const field = page.locator('#kptuAskField');
    await expect(field).toBeVisible();
    await field.fill(LONG_MEMO);
    await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).tap();
    await expect.poll(() => s.memoPosts.length).toBe(1);
    expect(s.memoPosts[0]).toMatchObject({ target_type: 'outside', target_id: KO, body: LONG_MEMO, quote: QUOTE });
    await expect.poll(() => noticeText(page)).toContain('댓글을 남겼어요');
    // 같은 곳을 마지막 색(처음은 노랑)으로 칠한다.
    await expect.poll(() => s.hlPosts.length).toBe(1);
    expect(s.hlPosts[0]).toMatchObject({ quote: QUOTE, mark_kind: 'highlight', mark_color: 'yellow' });
    const p1 = prose(page).locator('p').first();
    const memoLine = p1.locator('.hl-memo-line');
    await expect(memoLine).toHaveCount(1);
    await expect(memoLine).toHaveAttribute('data-memo', LONG_MEMO);
    // 메모 글자는 글 칸 글자에 섞이지 않는다(형광 자리 계산·복사 글이 그대로).
    await expect(p1).toHaveText(QUOTE_LINE);
    // 한 줄(…). HLM1: 누르면 펼침 대신 고치는 칸 — 긴 메모 전체가 칸에 들어 있다. 그대로 닫으면 저장 요청 없음.
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hl-memo-412.png` });
    // 요청 #4324: 누르면 수정 창이 아니라 그 자리에서 메모 전체가 펼쳐지고, 다시 누르면 접힌다. 글 칸 글자는 그대로.
    await memoLine.tap();
    await expect(field).toHaveCount(0);
    await expect(memoLine).toHaveClass(/is-open/);
    await expect(memoLine).toHaveAttribute('aria-expanded', 'true');
    await expect(memoLine.locator('.b')).toHaveText(LONG_MEMO);
    expect(await p1.evaluate(p => p.textContent)).toBe(QUOTE_LINE); // 펼친 글은 글 칸 글자(textContent)에 안 섞인다
    await memoLine.tap();
    await expect(memoLine).not.toHaveClass(/is-open/);
    expect(s.memoPatches).toEqual([]);

    await reload(page, 412);
    await expect(prose(page).locator('p').first().locator('.hl-memo-line')).toHaveAttribute('data-memo', LONG_MEMO);
    await expect(prose(page).locator('p').first().locator('mark.hl-mark')).toHaveText(QUOTE);
    await expect(prose(page).locator('p').nth(1).locator('.hl-memo-line')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('V90-HL3: 칠한 곳 ⋯ [삭제] → 그 칠에 단 댓글도 함께 지움(다른 문단 메모는 그대로) → [되돌리기]로 형광·메모 함께 되살림', async ({ page }) => {
    test.setTimeout(150000);
    const { errors, s } = await start(page, 412);
    // 칠한 글 배경 여덟 색은 서로 구분된다.
    expect(new Set(await paintedBackgrounds(page)).size).toBe(8);
    const leave = async (text, nth, body) => {
      await touchPick(page, text, { nth });
      await bar(page).getByRole('button', { name: '댓글', exact: true }).tap();
      await page.locator('#kptuAskField').fill(body);
      await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).tap();
    };
    await leave(QUOTE, 0, '첫째 메모');
    await expect.poll(() => s.memoPosts.length).toBe(1);
    await expect.poll(() => s.hlPosts.length).toBe(1);
    await leave('다른 이야기', 1, '둘째 메모');
    await expect.poll(() => s.memoPosts.length).toBe(2);
    await expect.poll(() => s.hlPosts.length).toBe(2);
    await expect(prose(page).locator('.hl-memo-line')).toHaveCount(2);
    await expect(prose(page).locator('mark.hl-mark')).toHaveCount(2);
    // 첫 문단의 칠을 지운다 → 그 칠의 메모(첫째)도 함께, 둘째 문단의 칠·메모는 그대로.
    await touchPick(page, QUOTE, { nth: 0 });
    await bar(page).getByRole('button', { name: '선택한 글 메뉴' }).tap();
    await bar(page).locator('.hl-bar-more').getByRole('button', { name: '삭제' }).tap();
    await expect.poll(() => s.hlDeletes.length).toBe(1);
    await expect.poll(() => s.memoDeletes.length).toBe(1);
    expect(s.memos.map(m => m.body)).toEqual(['둘째 메모']);
    await expect(prose(page).locator('p').first().locator('.hl-memo-line')).toHaveCount(0);
    await expect(prose(page).locator('p').first().locator('mark.hl-mark')).toHaveCount(0);
    await expect(prose(page).locator('p').nth(1).locator('.hl-memo-line')).toHaveAttribute('data-memo', '둘째 메모');
    await expect(prose(page).locator('p').nth(1).locator('mark.hl-mark')).toHaveCount(1);
    const note = page.locator('#kptuNotice:not([hidden])');
    await expect(note.locator('.kptu-notice-text')).toContainText('형광펜과 댓글을 삭제했어요');
    await expect(note.getByRole('button', { name: '되돌리기' })).toBeVisible();
    // [되돌리기] → 같은 색·같은 글로 다시 칠하고, 지운 메모도 같은 글·같은 말로 되살린다.
    await note.getByRole('button', { name: '되돌리기' }).tap();
    await expect.poll(() => s.hlPosts.length).toBe(3);
    await expect.poll(() => s.memoPosts.length).toBe(3);
    expect(s.hlPosts[2]).toMatchObject({ quote: QUOTE, mark_kind: 'highlight', mark_color: 'yellow' });
    expect(s.memoPosts[2]).toMatchObject({ target_id: KO, body: '첫째 메모', quote: QUOTE });
    await expect(prose(page).locator('p').first().locator('mark.hl-mark')).toHaveText(QUOTE);
    await expect(prose(page).locator('p').first().locator('.hl-memo-line')).toHaveAttribute('data-memo', '첫째 메모');
    // 메모만 따로 지우는 길(메모 표 지우기)은 그대로: 칠은 남는다.
    await reload(page, 412);
    await expect(prose(page).locator('p').first().locator('.hl-memo-line')).toHaveAttribute('data-memo', '첫째 메모');
    expect(errors).toEqual([]);
  });

  test('V90-HL3: 메모 없는 칠을 지우면 메모 표는 건드리지 않고 알림은 형광펜만', async ({ page }) => {
    test.setTimeout(90000);
    const { errors, s } = await start(page, 412);
    await touchPick(page, QUOTE);
    await bar(page).getByRole('button', { name: '형광펜 초록' }).tap();
    await expect.poll(() => s.hlPosts.length).toBe(1);
    await expect(prose(page).locator('mark.hl-mark')).toHaveText(QUOTE); // 칠이 그려진 뒤에 다시 고른다(그리기 전이면 손가락이 칠 위에 닿는다)
    await touchPick(page, QUOTE);
    await bar(page).getByRole('button', { name: '선택한 글 메뉴' }).tap();
    await bar(page).locator('.hl-bar-more').getByRole('button', { name: '삭제' }).tap();
    await expect.poll(() => s.hlDeletes.length).toBe(1);
    expect(s.memoDeletes).toEqual([]);
    await expect.poll(() => noticeText(page)).toContain('형광펜을 삭제했어요');
    expect(errors).toEqual([]);
  });

  // HLM1(요청 #3944): 메모 줄을 누르면 바로 고치기, 꾹 누르면 메모 메뉴 [메모 수정]·[메모 삭제](글 전체 메뉴 아님), 삭제는 메모만(칠 그대로) + 되돌리기.
  test('HLM1: 메모 줄 누르기 → 고치는 칸·저장, 꾹 누르기 → [댓글 수정]·[연결하기]·[댓글 삭제]만, 삭제 뒤 칠은 남음·되돌리기', async ({ page }) => {
    test.setTimeout(120000);
    const { errors, s } = await start(page, 412);
    await leaveMemo(page, s, '처음 메모');
    const line = () => prose(page).locator('p').first().locator('.hl-memo-line');
    await expect(line()).toHaveAttribute('data-memo', '처음 메모');
    // ① 누르기 = 그 자리 펼침(요청 #4324 — 수정 창 아님). 수정은 펼친 메모의 ⋯ → [메모 수정] → 고치는 칸(지금 메모가 들어 있음) → 저장하면 서버 메모 줄을 고치고 그 줄 글자가 바뀐다.
    await line().tap();
    await expect(page.locator('#kptuAskField')).toHaveCount(0);
    await expect(line()).toHaveClass(/is-open/);
    await line().locator('[data-hl-memo-more]').tap();
    await expect(page.locator('#rowMenu')).toBeVisible();
    await page.locator('#rowMenu').getByRole('button', { name: '댓글 수정' }).tap();
    const field = page.locator('#kptuAskField');
    await expect(field).toHaveValue('처음 메모');
    await expect(page.locator('#kptuAskText')).toHaveText('댓글 수정');
    await field.fill('고친 메모');
    await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).tap();
    await expect.poll(() => s.memoPatches.length).toBe(1);
    expect(s.memoPatches[0]).toMatchObject({ id: s.memos[0].id, body: '고친 메모' });
    await expect(line()).toHaveAttribute('data-memo', '고친 메모');
    await expect.poll(() => noticeText(page)).toContain('댓글을 저장했어요');
    expect(s.memoPosts.length).toBe(1);
    // ② 꾹 누르기(0.5초) = 메모 줄 메뉴 두 줄만(글 전체 ⋯ 메뉴 아님).
    const menu = await holdOpen(page, line());
    await expect(menu.locator('button')).toHaveText(['댓글 수정', '연결하기', '댓글 삭제']);
    await expect(page.locator('#ndObMenu:not([hidden])')).toHaveCount(0);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hl-memo-menu-412.png` });
    // ③ [메모 삭제] → 메모만 지운다(칠은 그대로) + [되돌리기].
    await menu.getByRole('button', { name: '댓글 삭제' }).tap();
    await expect.poll(() => s.memoDeletes.length).toBe(1);
    expect(s.hlDeletes).toEqual([]);
    await expect(line()).toHaveCount(0);
    await expect(prose(page).locator('p').first().locator('mark.hl-mark')).toHaveText(QUOTE);
    const note = page.locator('#kptuNotice:not([hidden])');
    await expect(note.locator('.kptu-notice-text')).toContainText('댓글을 삭제했어요');
    await note.getByRole('button', { name: '되돌리기' }).tap();
    await expect.poll(() => s.memoPosts.length).toBe(2);
    expect(s.memoPosts[1]).toMatchObject({ target_id: KO, body: '고친 메모', quote: QUOTE });
    await expect(line()).toHaveAttribute('data-memo', '고친 메모');
    expect(errors).toEqual([]);
  });

  test('HLM1: 메모 없는 칠을 누르면 메뉴에 [댓글 달기] → 저장하면 문단 아래 메모 줄, 다시 누르면 [댓글 수정]', async ({ page }) => {
    test.setTimeout(120000);
    const { errors, s } = await start(page, 412);
    await touchPick(page, QUOTE);
    await bar(page).getByRole('button', { name: '형광펜 초록' }).tap();
    await expect.poll(() => s.hlPosts.length).toBe(1);
    const mark = prose(page).locator('mark.hl-mark');
    await expect(mark).toHaveText(QUOTE);
    await page.evaluate(() => getSelection().removeAllRanges());
    const menu = page.locator('#hlMarkMenu');
    await mark.first().tap();
    await expect(menu).toBeVisible();
    await expect(menu.locator('button.row-act')).toHaveText(['밑줄로 바꾸기', '댓글 달기', '노트로 이어 쓰기', '연결하기', '복사', '삭제']);
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hl-pen-menu-412.png` });
    await menu.getByRole('button', { name: '댓글 달기' }).tap();
    const field = page.locator('#kptuAskField');
    await expect(page.locator('#kptuAskText')).toHaveText('댓글 달기');
    await field.fill('칠에 단 메모');
    await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).tap();
    await expect.poll(() => s.memoPosts.length).toBe(1);
    expect(s.memoPosts[0]).toMatchObject({ target_type: 'outside', target_id: KO, body: '칠에 단 메모', quote: QUOTE });
    expect(s.hlPosts.length).toBe(1); // 이미 칠한 곳 — 다시 칠하지 않는다
    await expect(prose(page).locator('p').first().locator('.hl-memo-line')).toHaveAttribute('data-memo', '칠에 단 메모');
    // 메모가 있으면 같은 자리 메뉴는 [메모 수정] — 그 메모를 고친다.
    await mark.first().tap();
    await expect(menu.locator('button.row-act')).toHaveText(['밑줄로 바꾸기', '댓글 수정', '노트로 이어 쓰기', '연결하기', '복사', '삭제']);
    await menu.getByRole('button', { name: '댓글 수정' }).tap();
    await expect(field).toHaveValue('칠에 단 메모');
    await field.fill('칠 메모 고침');
    await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).tap();
    await expect.poll(() => s.memoPatches.length).toBe(1);
    await expect(prose(page).locator('p').first().locator('.hl-memo-line')).toHaveAttribute('data-memo', '칠 메모 고침');
    expect(errors).toEqual([]);
  });

  test('서버가 새 세 색을 아직 거절하면 한 줄 안내만, 옛 색은 그대로 칠해짐', async ({ page }) => {
    test.setTimeout(90000);
    const { errors, s } = await start(page, 412, { refuseNew: true });
    await touchPick(page, QUOTE);
    await bar(page).getByRole('button', { name: '형광펜 진한 초록' }).tap();
    await expect.poll(() => noticeText(page)).toContain('이 색은 아직 저장되지 않아요');
    await expect(prose(page).locator('mark.hl-mark')).toHaveCount(0);
    await touchPick(page, QUOTE);
    await bar(page).getByRole('button', { name: '형광펜 진한 노랑' }).tap();
    await expect.poll(() => s.hlPosts.length).toBe(1);
    expect(s.hlPosts[0].mark_color).toBe('orange'); // 서버 이름은 그대로
    await expect(prose(page).locator('mark.hl-mark')).toHaveClass(/hl-c-orange/);
    expect(errors).toEqual([]);
  });
});

test('PC 1280: 같은 한 줄, ⋯ 안 복사·공유·노트로, Esc는 목록 → 줄 차례로 닫음', async ({ page }) => {
  test.setTimeout(90000);
  const { errors } = await start(page, 1280);
  await prose(page).locator('p').first().evaluate(el => {
    const node = [...el.childNodes].find(n => n.nodeType === 3 && n.data.includes('권력의'));
    const i = node.data.indexOf('권력의'), r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + '권력의 냉소를'.length);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  });
  await expect(bar(page)).toBeVisible();
  const line = await oneLine(page);
  expect(line.count).toBe(11); // 모양 단추(요청 5559번) + 여덟 색 + [댓글] + ⋯
  expect(line.spread).toBeLessThanOrEqual(2);
  await expectSketchShape(page);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hl-bar-1280.png` });
  await bar(page).getByRole('button', { name: '선택한 글 메뉴' }).click();
  const more = bar(page).locator('.hl-bar-more');
  await expect(more.locator('button:visible')).toHaveText(['복사', '공유', '노트로']);
  // 메뉴 줄은 서로 겹치지 않는다(한 줄을 누르면 그 줄만).
  const rows = await more.locator('button:visible').evaluateAll(bs => bs.map(b => b.getBoundingClientRect()).map(r => ({ top: r.top, bottom: r.bottom, h: r.height })));
  for (let i = 1; i < rows.length; i++) expect(rows[i].top).toBeGreaterThanOrEqual(rows[i - 1].bottom - 0.5);
  for (const r of rows) expect(r.h).toBeGreaterThanOrEqual(24);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hl-more-1280.png` });
  await more.getByRole('button', { name: '복사' }).click();
  await expect.poll(() => page.evaluate(() => window.__copied.at(-1) ?? '')).toContain('권력의 냉소를');
  await expect(bar(page)).toBeHidden();
  await prose(page).locator('p').first().evaluate(el => {
    const node = [...el.childNodes].find(n => n.nodeType === 3 && n.data.includes('권력의'));
    const i = node.data.indexOf('권력의'), r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 3);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  });
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole('button', { name: '선택한 글 메뉴' }).click();
  await expect(more).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(more).toBeHidden();
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bar(page)).toBeHidden();
  expect(errors).toEqual([]);
});

// HLM1 PC 1280: 메모 줄 우클릭 = 메모 줄 메뉴 두 줄(브라우저 메뉴·글 전체 ⋯ 메뉴 아님), Shift+F10도 같다. 누르기 = 고치는 칸.
test('HLM1 PC 1280: 메모 줄 우클릭 → [댓글 수정]·[연결하기]·[댓글 삭제]만, [댓글 수정] 저장', async ({ page }) => {
  test.setTimeout(90000);
  const { errors, s } = await start(page, 1280);
  await prose(page).locator('p').first().evaluate((el, q) => {
    const node = [...el.childNodes].find(n => n.nodeType === 3 && n.data.includes(q));
    const i = node.data.indexOf(q), r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + q.length);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, QUOTE);
  await expect(bar(page)).toBeVisible();
  await bar(page).getByRole('button', { name: '댓글', exact: true }).click();
  await page.locator('#kptuAskField').fill('피시 메모');
  await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).click();
  await expect.poll(() => s.memoPosts.length).toBe(1);
  await page.evaluate(() => getSelection().removeAllRanges());
  const line = prose(page).locator('p').first().locator('.hl-memo-line');
  await expect(line).toHaveAttribute('data-memo', '피시 메모');
  const prevented = page.evaluate(() => new Promise(done => document.addEventListener('contextmenu', e => done(e.defaultPrevented), { once: true })));
  await line.click({ button: 'right' });
  expect(await prevented).toBe(true);
  const menu = page.locator('#rowMenu');
  await expect(menu).toBeVisible();
  await expect(menu.locator('button')).toHaveText(['댓글 수정', '연결하기', '댓글 삭제']);
  await expect(page.locator('#ndObMenu:not([hidden])')).toHaveCount(0);
  if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hl-memo-menu-1280.png` });
  await menu.getByRole('button', { name: '댓글 수정' }).click();
  const field = page.locator('#kptuAskField');
  await expect(field).toHaveValue('피시 메모');
  await field.fill('피시 메모 고침');
  await page.keyboard.press('Control+Enter'); // 여러 줄 칸: Enter는 줄바꿈, Ctrl+Enter(또는 [저장])로 저장
  await expect.poll(() => s.memoPatches.length).toBe(1);
  await expect(line).toHaveAttribute('data-memo', '피시 메모 고침');
  // 누르기 = 그 자리 펼침(수정 창 아님 — 요청 #4324), 다시 누르면 접힘. Enter도 같다.
  await line.click();
  await expect(field).toHaveCount(0);
  await expect(line).toHaveClass(/is-open/);
  await expect(line.locator('.b')).toHaveText('피시 메모 고침');
  await line.click();
  await expect(line).not.toHaveClass(/is-open/);
  await line.focus();
  await page.keyboard.press('Enter');
  await expect(line).toHaveClass(/is-open/);
  expect(s.memoPatches.length).toBe(1);
  expect(errors).toEqual([]);
});

// 요청 #4324 MEMO2: 붙여 넣은 여러 줄 글(빈 줄·목록·굵게·태그 글자)은 저장도 그대로, 접으면 첫 줄만, 펼치면 서식대로(글자는 글자로만), 다시 불러와도 그대로.
const PASTED = '결론부터 말씀드리면\n\n- 첫째 항목\n- 둘째 **굵게** 항목\n\n1. 하나\n2. 둘\n<script>window.__memoXss=1</script><b>태그</b>';
for (const width of [412, 1280]) {
  test.describe(`여러 줄 ${width}`, () => {
  test.use({ hasTouch: width < 761, isMobile: width < 761 });
  test(`여러 줄 글 붙여 넣기 → 저장 그대로 → 첫 줄 미리보기·펼치면 서식·스크립트는 글자 → 다시 불러와도 그대로 → ⋯ [댓글 수정]은 여러 줄 (${width})`, async ({ page }) => {
    test.setTimeout(150000);
    const { errors, s } = await start(page, width);
    if (width < 761) {
      await leaveMemo(page, s, PASTED);
      expect(s.memoPosts[0].body).toBe(PASTED); // 줄바꿈·빈 줄이 저장 단계에서 지워지지 않는다
    } else {
      // PC: 서버에 있는 여러 줄 메모(저장 길은 폰 412 시험이 지킨다)를 다시 불러와 본다.
      s.memos.push({ id: 'c4000000-0000-4000-8000-000000000099', workspace_id: 'w', target_type: 'outside', target_id: KO, target_title: '가상 글 2', body: PASTED, quote: QUOTE, kind: null, created_at: '2026-12-13T01:00:00Z', updated_at: '2026-12-13T01:00:00Z' });
      await reload(page, width);
    }
    const line = () => prose(page).locator('p').first().locator('.hl-memo-line');
    await expect(line()).toHaveAttribute('data-memo', PASTED);
    await expect(line()).toHaveAttribute('data-memo-head', '결론부터 말씀드리면 …');
    await expect(page.locator('#kptuAskField')).toHaveCount(0);
    for (const round of [0, 1]) {
      if (round) await reload(page, width);
      await line().click();
      await expect(line()).toHaveClass(/is-open/);
      const b = line().locator('.b');
      await expect(b.locator('p')).toHaveCount(2);
      await expect(b.locator('ul > li')).toHaveText(['첫째 항목', '둘째 굵게 항목']);
      await expect(b.locator('ol > li')).toHaveCount(2);
      await expect(b.locator('strong')).toHaveText('굵게');
      await expect(b.locator('p').first()).toHaveText('결론부터 말씀드리면');
      await expect(b.locator('script')).toHaveCount(0);
      await expect(b.locator('b')).toHaveCount(0);
      await expect(b.locator('p').nth(1)).toContainText('<script>window.__memoXss=1</script><b>태그</b>');
      expect(await page.evaluate(() => window.__memoXss)).toBeUndefined();
      expect(await prose(page).locator('p').first().evaluate(p => p.textContent)).toBe(QUOTE_LINE); // 글 칸 글자(textContent)에 안 섞임
    }
    // 수정: 펼친 메모 ⋯ → [메모 수정] → 여러 줄 칸에 원문 그대로 → 줄을 더해 저장.
    await line().locator('[data-hl-memo-more]').click();
    await page.locator('#rowMenu').getByRole('button', { name: '댓글 수정' }).click();
    const field = page.locator('#kptuAskField');
    await expect(field).toHaveValue(PASTED);
    await field.fill(PASTED + '\n\n마지막 줄');
    await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).click();
    await expect.poll(() => s.memoPatches.length).toBe(1);
    expect(s.memoPatches[0].body).toBe(PASTED + '\n\n마지막 줄');
    await expect(line()).toHaveClass(/is-open/); // 고쳐 다시 그려도 펼친 채
    await expect(line().locator('.b p').last()).toHaveText('마지막 줄');
    expect(errors).toEqual([]);
  });
  });
}
