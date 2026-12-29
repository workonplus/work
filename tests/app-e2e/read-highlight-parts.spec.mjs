import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { noticeText } from './helpers/small-notice.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { clickSheetSub, clickView } from './helpers/shell-navigation.mjs';
import { openParts } from './helpers/now-detail-parts.mjs';
import { MARKS_BOX } from './helpers/note-view.mjs';
// HLS1(요청 3946번, 사용자 2026-12-09): 읽을 거리 글 아래 AI '요약'·'시사점' 칸에서도 본문처럼 글을 골라 형광펜을 칠하고 메모를 단다.
// 실제 앱 CSS로 띄운 읽을 거리 글에서(서버는 흉내 — app_news_highlights·app_memos만 기억, 글은 모두 가상):
//  ① 요약 칸에서 고른 글 → 색 → 서버에 칸 구분(source_part = summary), 요약 칸에만 칠함. 같은 글자가 본문에 있어도 본문에는 칠하지 않고,
//     본문에 칠한 같은 글자도 요약 칸에 번지지 않는다. 다시 불러와도 그대로.
//  ② 시사점 칸 [메모] → 시사점 칸을 먼저 칠하고(source_part = implications) 메모 한 줄이 시사점 칸 문단 아래. 다시 불러와도 그대로.
//     메모 줄 누르기 = 수정, 메뉴 [메모 삭제] = 삭제(칠은 그대로).
//  ③ 모아 보기([밑줄] 탭) 줄에 어느 칸인지(요약·시사점) 보인다. 본문 줄은 칸 이름 없음.
//  ④ 요약이 다시 만들어져 자리를 못 찾으면 형광펜·메모는 남고(지우기 요청 없음) 요약 칸 아래 안내 한 줄.
//  ⑤ 서버가 칸 구분을 아직 모르면(DB 적용 전) 요약 칸 칠하기만 한 줄 안내로 거절, 본문 칠하기는 그대로.
//  폰 412(손가락)·PC 1280(마우스) 둘 다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const KO = 'a2000000-0000-4000-8000-000000000002';
const SAME = '권력의 냉소를 받아들이지 않는다';
const QUOTE_LINE = '첫 문장이 여기 있어요. ' + SAME + '. 끝 문장이에요.';
const SUMMARY = '가상 요약 첫 줄이에요. ' + SAME + '고 적었어요.';
const SUM_PICK = '가상 요약 첫 줄';
const IMP = '현장 모임 방식을 다시 살펴볼 만해요.';
const IMP_PICK = '현장 모임 방식';
const post = { id: KO, source_key: 'ex-a', kind: 'statement', lang: 'ko', title: '가상 글 2', title_ko: null, url: 'https://example.org/statement/2', published_at: '2026-10-06T00:30:00Z', fetched_at: '2026-10-06T00:40:00Z', summary_ko: '가상 요약.', key_sentences: [], has_body: true, author: null, body_ko: null };
const SOURCES = [{ key: 'ex-a', name: '가상매체', group: 'labor', lang: 'ko' }];
const detailOf = summary => ({ level: 'full', summary, key_sentences: [], relevance: null, implications: { kptu: IMP, labor: '' }, related: [], generated_at: '2026-10-06T01:00:00Z', context_at: null });

async function server(page, { noPart = false } = {}) {
  const s = { hl: [], hlPosts: [], hlDeletes: [], memos: [], memoPosts: [], memoDeletes: [], memoPatches: [], summary: SUMMARY, noPart };
  let n = 0;
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const body = req.postDataJSON?.() ?? null;
    const idOf = () => (u.searchParams.get('id') || '').replace(/^eq\./, '');
    if (p === '/functions/v1/outside-feed') return ok({ ok: true, sources: SOURCES });
    if (p === '/functions/v1/news-feed') return ok({ ok: true, sources: [], limits: {} });
    if (p === '/functions/v1/ai-assist') return body?.kind === 'now_detail' ? ok({ ok: true, kind: 'now_detail', detail: detailOf(s.summary), stale: false }) : ok({ ok: true, ran: false, added: 0 });
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    if (table === 'app_outside_articles') return ok([post]);
    if (table === 'app_outside_article_bodies') return ok([{ state: 'ok', reason: null, blocks: [{ t: 'p', text: QUOTE_LINE }] }]);
    if (table === 'app_news_highlights') {
      if (method === 'POST') {
        // DB 20261209230000 적용 전: 모르는 칸 이름은 PostgREST가 400(PGRST204)으로 거절한다.
        if (s.noPart && 'source_part' in body) return ok({ code: 'PGRST204', message: "Could not find the 'source_part' column" }, 400);
        const row = { source_part: null, ...body, id: 'b3000000-0000-4000-8000-0000000000' + String(++n).padStart(2, '0'), created_at: `2026-12-09T01:${String(n).padStart(2, '0')}:00Z`, updated_at: `2026-12-09T01:${String(n).padStart(2, '0')}:00Z` };
        s.hlPosts.push(body); s.hl.unshift(row); return ok([row], 201);
      }
      if (method === 'PATCH') { const h = s.hl.find(x => x.id === idOf()); if (h) Object.assign(h, body); return ok(h ? [h] : []); }
      if (method === 'DELETE') { s.hlDeletes.push(idOf()); s.hl = s.hl.filter(x => x.id !== idOf()); return route.fulfill({ status: 204 }); }
      return ok(s.hl);
    }
    if (table === 'app_memos') {
      if (method === 'POST') {
        const row = { id: 'c4000000-0000-4000-8000-0000000000' + String(++n).padStart(2, '0'), target_type: body.target_type, target_id: body.target_id, target_title: body.target_title ?? null, body: body.body, quote: body.quote ?? null, kind: body.kind ?? null, created_at: `2026-12-09T02:${String(n).padStart(2, '0')}:00Z`, updated_at: `2026-12-09T02:${String(n).padStart(2, '0')}:00Z` };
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
const sumZone = page => nd(page).locator('[data-nd-summary] [data-nd-hl-part="summary"]');
const impZone = page => nd(page).locator('[data-nd-implications] [data-nd-hl-part="implications"]');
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
  // A29: 요약·시사점 칸은 칩을 눌러야 펼쳐진다(칸을 칠하는 시험이라 둘 다 펼침). 다시 불러오거나 글을 다시 열면 접혀 있으므로 그때마다 누른다.
  await openParts(nd(page));
}
async function start(page, width, opts) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await openHome(page);
  const s = await server(page, opts);
  await openArticle(page, width);
  await expect(sumZone(page)).toBeVisible();
  return { errors, s };
}
async function reload(page, width) {
  await page.reload();
  try { await expect(prose(page).locator('p').first()).toHaveText(QUOTE_LINE, { timeout: 15000 }); }
  catch { await openArticle(page, width); }
  await openParts(nd(page)); // A29: 다시 불러온 뒤에는 칸이 접혀 있다(위 openArticle 안에서 이미 눌렀으면 다시 누르지 않음)
  await expect(sumZone(page)).toBeVisible();
}
// 글 칸(zoneSel 안 nth번째 문단)에서 text를 고른다. 손가락 기기는 글자 위를 실제로 눌러 본 뒤(고르기 손잡이는 headless가 못 띄움) 선택 API로 넓히고,
// 마우스는 글 칸에서 누른 채 선택 API로 고르고 뗀다(고른 글 줄은 뗀 뒤 뜬다).
async function pick(page, zoneSel, text, { touch = false } = {}) {
  const spot = await page.evaluate(({ zoneSel, t }) => {
    const zone = document.querySelector(zoneSel);
    const walker = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT), nodes = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
    const full = nodes.map(n => n.data).join(''), at = full.indexOf(t);
    if (at < 0) return null;
    const pos = k => { let a = 0; for (const n of nodes) { if (k <= a + n.data.length) return [n, k - a]; a += n.data.length; } return null; };
    const r = document.createRange(); r.setStart(...pos(at)); r.setEnd(...pos(at + t.length));
    const b = r.getClientRects()[0];
    return { x: b.left + Math.min(4, b.width / 2), y: b.top + b.height / 2 };
  }, { zoneSel, t: text });
  expect(spot).not.toBeNull();
  if (touch) await page.touchscreen.tap(spot.x, spot.y);
  // 마우스: 누른 채(끄는 중) 선택 API로 고른 뒤 뗀다 — 고른 뒤에 누르면 누르는 순간 선택이 접혀(브라우저 기본) 바쁠 때 줄이 안 떴다.
  else { await page.mouse.move(spot.x, spot.y); await page.mouse.down(); }
  await page.evaluate(({ zoneSel, t }) => {
    const zone = document.querySelector(zoneSel);
    const walker = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT), nodes = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node);
    const full = nodes.map(n => n.data).join(''), at = full.indexOf(t);
    const pos = k => { let a = 0; for (const n of nodes) { if (k <= a + n.data.length) return [n, k - a]; a += n.data.length; } return null; };
    const r = document.createRange(); r.setStart(...pos(at)); r.setEnd(...pos(at + t.length));
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, { zoneSel, t: text });
  if (!touch) await page.mouse.up();
  await expect(bar(page)).toBeVisible();
}
const SUM_SEL = '#outsideRoot [data-now-detail] [data-nd-hl-part="summary"]';
const IMP_SEL = '#outsideRoot [data-now-detail] [data-nd-hl-part="implications"]';
const BODY_SEL = '#outsideRoot [data-now-detail] [data-nd-prose]';
const press = (loc, touch) => (touch ? loc.tap() : loc.click());

for (const [label, width, touch] of [['폰 412 손가락', 412, true], ['PC 1280', 1280, false]]) {
  test.describe(label, () => {
    if (touch) test.use({ hasTouch: true, isMobile: true });

    test('요약 칸 칠하기(칸 구분 저장) · 본문 같은 글자와 섞이지 않음 · 다시 불러와도 그대로 · 모아 보기에 칸 표시', async ({ page }) => {
      test.setTimeout(150000);
      const { errors, s } = await start(page, width);
      // ① 요약 칸에서 골라 칠한다 → 서버에 source_part = summary, 요약 칸에만 칠함.
      await pick(page, SUM_SEL, SUM_PICK, { touch });
      await press(bar(page).getByRole('button', { name: '형광펜 초록' }), touch);
      await expect.poll(() => s.hlPosts.length).toBe(1);
      expect(s.hlPosts[0]).toMatchObject({ source_type: 'outside', source_id: KO, quote: SUM_PICK, mark_kind: 'highlight', mark_color: 'green', source_part: 'summary' });
      await expect(sumZone(page).locator('mark.hl-mark')).toHaveText(SUM_PICK);
      await expect(sumZone(page).locator('mark.hl-mark')).toHaveClass(/hl-c-green/);
      await expect(prose(page).locator('mark.hl-mark')).toHaveCount(0);
      await expect(sumZone(page).locator('p.nd-sum')).toHaveText(SUMMARY); // 글자는 그대로

      // 본문에 칠한 같은 글자(요약에도 있는 글자)는 요약 칸에 번지지 않고, 본문 줄은 칸을 보내지 않는다.
      await pick(page, BODY_SEL, SAME, { touch });
      await press(bar(page).getByRole('button', { name: '형광펜 분홍' }), touch);
      await expect.poll(() => s.hlPosts.length).toBe(2);
      expect('source_part' in s.hlPosts[1]).toBe(false);
      await expect(prose(page).locator('mark.hl-mark')).toHaveText(SAME);
      await expect(sumZone(page).locator('mark.hl-mark')).toHaveCount(1);
      await expect(sumZone(page).locator('mark.hl-mark')).toHaveText(SUM_PICK);
      // 요약 칸의 같은 글자를 칠해도 본문 칠은 그대로 하나.
      await pick(page, SUM_SEL, SAME, { touch });
      await press(bar(page).getByRole('button', { name: '형광펜 파랑' }), touch);
      await expect.poll(() => s.hlPosts.length).toBe(3);
      expect(s.hlPosts[2]).toMatchObject({ quote: SAME, source_part: 'summary' });
      await expect(sumZone(page).locator('mark.hl-mark')).toHaveCount(2);
      await expect(prose(page).locator('mark.hl-mark')).toHaveCount(1);
      await expect(prose(page).locator('mark.hl-mark')).toHaveClass(/hl-c-pink/);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hls-summary-${width}.png` });

      // 다시 불러와도 각 칸 그대로.
      await reload(page, width);
      await expect(sumZone(page).locator('mark.hl-mark')).toHaveCount(2);
      await expect(sumZone(page).locator('mark.hl-mark').first()).toHaveText(SUM_PICK);
      await expect(prose(page).locator('mark.hl-mark')).toHaveCount(1);
      await expect(prose(page).locator('mark.hl-mark')).toHaveText(SAME);

      // ③ 모아 보기([노트] 안 [밑줄·메모] 칸 — MENU125b): 요약 칸 줄에는 '요약', 본문 줄에는 칸 이름 없음.
      if (touch) await nd(page).locator('[data-nd-close]').tap();
      await page.locator('[data-read-bar-item="marks"]:visible').click();
      const rows = page.locator(MARKS_BOX + ' [data-nh-row]');
      await expect(rows).toHaveCount(3);
      const parts = await rows.evaluateAll(rs => rs.map(r => [r.querySelector('.nh-q').textContent, r.querySelector('[data-nh-part]')?.textContent || '']));
      expect(parts.sort()).toEqual([[SAME, ''], [SAME, '요약'], [SUM_PICK, '요약']].sort());
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hls-list-${width}.png` });
      expect(errors).toEqual([]);
    });

    test('시사점 칸 [메모] → 칸 칠하고 메모 한 줄 · 다시 불러와도 그대로 · 댓글 수정·삭제', async ({ page }) => {
      test.setTimeout(150000);
      const { errors, s } = await start(page, width);
      await pick(page, IMP_SEL, IMP_PICK, { touch });
      await press(bar(page).getByRole('button', { name: '댓글', exact: true }), touch);
      const field = page.locator('#kptuAskField');
      await field.fill('시사점에 단 메모');
      await press(page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }), touch);
      await expect.poll(() => s.memoPosts.length).toBe(1);
      expect(s.memoPosts[0]).toMatchObject({ target_type: 'outside', target_id: KO, body: '시사점에 단 메모', quote: IMP_PICK });
      expect(s.hlPosts).toHaveLength(1);
      expect(s.hlPosts[0]).toMatchObject({ quote: IMP_PICK, mark_kind: 'highlight', source_part: 'implications' });
      await expect(impZone(page).locator('mark.hl-mark')).toHaveText(IMP_PICK);
      const line = impZone(page).locator('.hl-memo-line');
      await expect(line).toHaveAttribute('data-memo', '시사점에 단 메모');
      await expect(prose(page).locator('.hl-memo-line')).toHaveCount(0);
      await expect(sumZone(page).locator('.hl-memo-line')).toHaveCount(0);
      await expect(impZone(page).locator('p.nd-imp').first()).toContainText(IMP); // 메모 글자는 칸 글자에 섞이지 않는다
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/hls-memo-${width}.png` });

      await reload(page, width);
      await expect(impZone(page).locator('mark.hl-mark')).toHaveText(IMP_PICK);
      await expect(impZone(page).locator('.hl-memo-line')).toHaveAttribute('data-memo', '시사점에 단 메모');

      // 메모 줄 누르기 = 그 자리 펼침(요청 #4324), 펼친 메모 ⋯ → [메모 수정] = 수정.
      await press(impZone(page).locator('.hl-memo-line'), touch);
      await expect(field).toHaveCount(0);
      await press(impZone(page).locator('.hl-memo-line [data-hl-memo-more]'), touch);
      await press(page.locator('#rowMenu').getByRole('button', { name: '댓글 수정' }), touch);
      await expect(field).toHaveValue('시사점에 단 메모');
      await field.fill('고친 메모');
      await press(page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }), touch);
      await expect.poll(() => s.memoPatches.length).toBe(1);
      expect(s.memoPatches[0]).toMatchObject({ body: '고친 메모' });
      await expect(impZone(page).locator('.hl-memo-line')).toHaveAttribute('data-memo', '고친 메모');

      // 메모 줄 메뉴(폰 꾹 누르기 · PC 우클릭) [메모 삭제] = 메모만 지움, 칠은 그대로.
      const memoLine = impZone(page).locator('.hl-memo-line');
      if (touch) {
        const b = await memoLine.boundingBox(), x = b.x + Math.min(b.width / 2, 40), y = b.y + b.height / 2;
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
        await page.waitForTimeout(700);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else await memoLine.click({ button: 'right' });
      const menu = page.locator('#rowMenu');
      await expect(menu).toBeVisible();
      await press(menu.getByRole('button', { name: '댓글 삭제' }), touch);
      await expect.poll(() => s.memoDeletes.length).toBe(1);
      await expect(impZone(page).locator('.hl-memo-line')).toHaveCount(0);
      await expect(impZone(page).locator('mark.hl-mark')).toHaveText(IMP_PICK);
      expect(s.hlDeletes).toEqual([]);
      expect(errors).toEqual([]);
    });

    test('요약이 다시 만들어져 자리를 못 찾으면 형광펜·댓글은 남고 안내 한 줄', async ({ page }) => {
      test.setTimeout(120000);
      const { errors, s } = await start(page, width);
      await pick(page, SUM_SEL, SUM_PICK, { touch });
      await press(bar(page).getByRole('button', { name: '댓글', exact: true }), touch);
      await page.locator('#kptuAskField').fill('요약 메모');
      await press(page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }), touch);
      await expect.poll(() => s.memoPosts.length).toBe(1);
      await expect(sumZone(page).locator('.hl-memo-line')).toHaveCount(1);
      await expect(nd(page).locator('[data-nd-hl-lost]')).toHaveCount(0);
      s.summary = '새로 만든 요약이에요. 내용이 달라졌어요.';
      await reload(page, width);
      await expect(sumZone(page).locator('p.nd-sum')).toHaveText(s.summary);
      await expect(sumZone(page).locator('mark.hl-mark')).toHaveCount(0);
      const lost = nd(page).locator('[data-nd-summary] [data-nd-hl-lost]');
      await expect(lost).toHaveText('요약이 새로 만들어져 형광펜 1개 자리를 못 찾았어요 · 형광펜·댓글은 밑줄 목록에 그대로 있어요');
      expect(s.hlDeletes).toEqual([]);
      expect(s.memoDeletes).toEqual([]);
      expect(s.hl).toHaveLength(1);
      expect(s.memos).toHaveLength(1);
      expect(errors).toEqual([]);
    });
  });
}

test('PC 1280: 서버가 칸 구분을 아직 모르면 요약 칸 칠하기만 한 줄 안내, 본문은 그대로', async ({ page }) => {
  test.setTimeout(120000);
  const { errors, s } = await start(page, 1280, { noPart: true });
  await pick(page, SUM_SEL, SUM_PICK);
  await bar(page).getByRole('button', { name: '형광펜 노랑' }).click();
  await expect.poll(() => noticeText(page)).toContain('요약·시사점 칸 형광펜은 아직 쓸 수 없어요');
  await expect(sumZone(page).locator('mark.hl-mark')).toHaveCount(0);
  expect(s.hl).toHaveLength(0);
  await pick(page, BODY_SEL, SAME);
  await bar(page).getByRole('button', { name: '형광펜 노랑' }).click();
  await expect.poll(() => s.hl.length).toBe(1);
  await expect(prose(page).locator('mark.hl-mark')).toHaveText(SAME);
  expect(errors).toEqual([]);
});
