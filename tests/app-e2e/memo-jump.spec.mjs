import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { marksTab, noteViewOpen, MEMOS_BOX } from './helpers/note-view.mjs';
// HLJ1(요청 3958번, 2026-12-09 사용자 — 폰 412 노트 › [메모] 탭): 읽을 거리 글에 단 형광펜 메모 줄을 누르면
//  ① 한 번에(처음 누를 때도) ② 맨 아래 메모 칸이 아니라 본문 속 그 형광펜·메모 한 줄 자리로 간다 — 머리 줄 아래·하단바 위에 보인다.
//  ③ 뒤로 가기 한 번 = 메모 모아 보기. ④ 본문이 늦게 오거나 글 안 사진이 늦게 와도 한 번에. ⑤ 글 전체 메모(형광펜 없음)는 지금처럼 아래 메모 칸 그 줄.
// 저장한 글(reading)도 같은 공용 길(text-highlights.js 메모 줄 칠하기). 공용 부품이라 --repeat-each=5로도 돌려 본다. 글·서버는 모두 가상.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const KO = 'a3000000-0000-4000-8000-000000000001'; // 읽을 거리(사회운동 글)
const RD = 'a3000000-0000-4000-8000-000000000002'; // 저장한 글
const HL = 'b3000000-0000-4000-8000-000000000001', HLR = 'b3000000-0000-4000-8000-000000000002';
const MQ = 'c3000000-0000-4000-8000-000000000001', MW = 'c3000000-0000-4000-8000-000000000002', MR = 'c3000000-0000-4000-8000-000000000003';
// HLS1: 요약 칸 형광펜(source_part = summary)에 단 메모 — 본문 칸이 아니라 요약 칸 그 자리로.
const HLS = 'b3000000-0000-4000-8000-000000000003', MS = 'c3000000-0000-4000-8000-000000000004', SUM_Q = '상세 요약';
const PARAS = 60, AT = 44;
const para = n => `문단 ${n}: 가상 글의 ${n}번째 대목이에요. 현장 상황을 하나씩 짚어 보며 길게 이어지는 설명이 계속돼요. 같은 말을 돌려 쓰지 않으려고 번호를 붙였어요.`;
const QUOTE = `가상 글의 ${AT}번째 대목이에요.`;
const SOURCES = [{ key: 'ex-a', name: '가상매체', group: 'labor', lang: 'ko' }];
const post = { id: KO, source_key: 'ex-a', kind: 'statement', lang: 'ko', title: '가상 긴 성명', title_ko: null, url: 'https://example.org/statement/9', published_at: '2026-12-06T00:30:00Z', fetched_at: '2026-12-06T00:40:00Z', summary_ko: '가상 요약.', key_sentences: [], has_body: true, author: null, body_ko: null };
const DETAIL = { level: 'full', summary: '가상 상세 요약.', key_sentences: [], relevance: null, implications: { kptu: '가상 시사점.', labor: '' }, related: [], generated_at: '2026-12-06T01:00:00Z', context_at: null };
const PIC = 'https://example.org/pic.png';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const hl = (id, type, src) => ({ id, workspace_id: 'w', source_type: type, source_id: src, quote: QUOTE, quote_prefix: `문단 ${AT}: `, quote_suffix: ' 현장', memo: null, mark_kind: 'highlight', mark_color: 'yellow', source_title: '가상', source_media: 'example.org', source_date: '2026-12-06T00:30:00Z', source_url: 'https://example.org/x', created_at: '2026-12-08T01:00:00Z', updated_at: '2026-12-08T01:00:00Z' });
const memo = (id, type, src, body, quote, at) => ({ id, workspace_id: 'w', target_type: type, target_id: src, target_title: type === 'reading' ? '가상 저장 글' : '가상 긴 성명', body, quote, kind: null, created_at: at, updated_at: at });

async function server(page, { bodyDelay = 0, pic = false, picDelay = 0 } = {}) {
  const blocks = [];
  for (let i = 1; i <= PARAS; i++) { blocks.push({ t: 'p', text: para(i) }); if (pic && i === 20) blocks.push({ t: 'img', src: PIC, alt: '가상 사진' }); }
  const reading = { id: RD, url: 'https://example.com/r', title: '가상 저장 글', site: 'example.com', saved_at: '2026-12-06T01:00:00Z', read_at: '2026-12-06T02:00:00Z', body_state: 'ok', body_at: '2026-12-06T01:00:10Z', business_area_id: null, updated_at: '2026-12-06T02:00:00Z', news_article_id: null, outside_article_id: null, body: Array.from({ length: PARAS }, (_, i) => para(i + 1)).join('\n\n') };
  if (pic) await page.route(PIC, async r => { if (picDelay) await new Promise(f => setTimeout(f, picDelay)); return r.fulfill({ status: 200, contentType: 'image/png', body: PNG }); });
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method(), q = u.searchParams;
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const body = req.postDataJSON?.() ?? null;
    if (p === '/functions/v1/outside-feed') return ok({ ok: true, sources: SOURCES });
    if (p === '/functions/v1/news-feed') return ok({ ok: true, sources: [], limits: {} });
    if (p === '/functions/v1/ai-assist') return body?.kind === 'now_detail' ? ok({ ok: true, kind: 'now_detail', detail: DETAIL, stale: false }) : ok({ ok: true, ran: false, added: 0 });
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    if (table === 'app_outside_articles') return ok([post]);
    if (table === 'app_outside_article_bodies') { if (bodyDelay) await new Promise(f => setTimeout(f, bodyDelay)); return ok([{ state: 'ok', reason: null, blocks }]); }
    if (table === 'app_news_highlights') return method === 'GET' ? ok([hl(HL, 'outside', KO), hl(HLR, 'reading', RD), { ...hl(HLS, 'outside', KO), quote: SUM_Q, quote_prefix: '가상 ', quote_suffix: '.', source_part: 'summary' }]) : route.fulfill({ status: 204 });
    if (table === 'app_reading_items') {
      if (method !== 'GET') return ok([]);
      if (q.get('news_article_id') || q.get('outside_article_id')) return ok([]);
      const withBody = (q.get('select') || '').includes('body');
      if (withBody && bodyDelay) await new Promise(f => setTimeout(f, bodyDelay));
      const id = (q.get('id') || '').replace(/^eq\./, ''), { body: text, ...rest } = reading;
      return ok(id && id !== RD ? [] : [withBody ? { ...rest, body: text } : rest]);
    }
    if (table === 'app_outside_reads' || table === 'app_feed_reads') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table === 'app_outside_sources') return ok(SOURCES.map(x => ({ source_key: x.key, enabled: true, last_ok_at: '2026-12-05T09:07:00Z', last_error: null })));
    if (table === 'app_outside_seen') return ok([{ seen_at: '2026-12-06T00:00:00Z' }]);
    if (table === 'app_now_signals' || table === 'app_outside_now_signals') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table === 'app_notes' || table === 'app_note_folders' || table === 'app_note_comments' || table === 'app_record_links') return ok([]);
    if (table.startsWith('app_now_') || table.startsWith('app_news_') || table.startsWith('app_outside_')) return ok([]);
    return route.fallback();
  });
  await routeMemos(page, { memos: [
    memo(MQ, 'outside', KO, '형광펜에 단 가상 메모', QUOTE, '2026-12-08T03:00:00Z'),
    memo(MW, 'outside', KO, '글 전체에 단 가상 메모', null, '2026-12-08T02:00:00Z'),
    memo(MR, 'reading', RD, '저장한 글 형광펜 가상 메모', QUOTE, '2026-12-08T01:00:00Z'),
    memo(MS, 'outside', KO, '요약 칸 형광펜 가상 메모', SUM_Q, '2026-12-08T00:30:00Z'),
  ] });
}
async function start(page, width, opts) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  await server(page, opts);
  await openMemoView(page);
  return errors;
}
async function openMemoView(page) {
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  const tab = await marksTab(page, 'comment'); // MENU125b: [밑줄·댓글] 칸을 열고 그 안 전환
  await expect(tab).toBeVisible();
  if ((await tab.getAttribute('aria-pressed')) !== 'true') await tab.click();
  await expect(page.locator(`#noteRows [data-memo-line="${MQ}"]`)).toBeVisible();
}
// 본문 속 메모 한 줄(과 그 형광펜)이 화면 안이고 머리 줄·하단바에 가려지지 않았는지.
async function seen(page, root, memoId) {
  return page.evaluate(([root, id]) => {
    const line = document.querySelector(`${root} .hl-memo-line[data-memo-id="${id}"]`);
    if (!line) return 'no-line';
    const mark = line.closest('p')?.querySelector('mark.hl-mark');
    for (const [name, el] of [['line', line], ['mark', mark]]) {
      if (!el) return `no-${name}`;
      const r = el.getClientRects()[0];
      if (!r) return `no-rect-${name}`;
      if (r.top < 0 || r.bottom > innerHeight) return `out-${name} ${Math.round(r.top)}..${Math.round(r.bottom)} / ${innerHeight}`;
      const hit = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2);
      if (!el.contains(hit) && hit !== el) return `covered-${name} by ${hit?.tagName}.${hit?.className}`;
    }
    return 'ok';
  }, [root, memoId]);
}
const OUT = '#outsideRoot [data-now-detail]';
const tap = async (page, l, width) => { await expect(l).toBeVisible(); if (width < 761) await l.tap(); else await l.click(); };

for (const [label, width] of [['phone-412', 412], ['pc-1280', 1280]]) {
  for (const [what, opts] of [['', {}], [' · 본문이 늦게 옴', { bodyDelay: 900 }], [' · 글 안 사진이 늦게 옴', { pic: true, picDelay: 1200 }]]) {
    test(`메모 줄을 한 번 누르면 읽을 거리 본문 속 그 형광펜·댓글 자리가 보인다${what} (${label})`, async ({ page }) => {
      test.setTimeout(90000);
      const errors = await start(page, width, opts);
      await tap(page, page.locator(`#noteRows [data-memo-line="${MQ}"] [data-memo-open]`), width);
      await expect(page.locator(`${OUT} .nd-title`)).toHaveText('가상 긴 성명');
      await expect.poll(() => seen(page, OUT, MQ), { timeout: 8000 }).toBe('ok');
      // 글 맨 위·맨 아래 메모 칸에 머물지 않는다(첫 문단은 화면 위로 지나감, 아래 메모 칸 머리는 화면 밖).
      expect(await page.evaluate(sel => {
        const first = document.querySelector(`${sel} [data-nd-prose] p`).getBoundingClientRect();
        const thread = document.querySelector(`${sel} [data-nd-memos]`).getBoundingClientRect();
        return first.bottom < 60 && thread.top > innerHeight;
      }, OUT)).toBe(true);
      // 늦게 끝나는 일(요약·사진)이 지나도 그 자리 그대로.
      await page.waitForTimeout(600);
      expect(await seen(page, OUT, MQ)).toBe('ok');
      // 뒤로 가기 한 번 = 메모 모아 보기.
      await page.goBack();
      await expect(page.locator(`#noteRows [data-memo-line="${MQ}"]`)).toBeVisible();
      expect(errors).toEqual([]);
    });
  }

  test(`글 전체 메모(형광펜 없음)는 지금처럼 아래 메모 칸 그 줄로 (${label})`, async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, width);
    await tap(page, page.locator(`#noteRows [data-memo-line="${MW}"] [data-memo-open]`), width);
    await expect(page.locator(`${OUT} .nd-title`)).toHaveText('가상 긴 성명');
    await expect.poll(() => page.evaluate(([sel, id]) => {
      const row = document.querySelector(`${sel} [data-nd-memos] [data-cm-row="${id}"]`);
      const r = row?.getBoundingClientRect();
      return !!r && r.top >= 0 && r.bottom <= innerHeight;
    }, [OUT, MW]), { timeout: 8000 }).toBe(true);
    await page.goBack();
    await expect(page.locator(`#noteRows [data-memo-line="${MW}"]`)).toBeVisible();
    expect(errors).toEqual([]);
  });

  // RTB2(2026-12-10 사용자 결정, 요청 3992): 옛 읽을 거리 화면 안 [메모] 탭은 [읽기] 아래 막대 [메모](읽을 거리·저장한 글 어디서 남겼든 모아 보기)가 되었다.
  test(`노트 안 [밑줄·댓글]의 [메모] — 읽을 거리 글 메모 줄을 눌러도 본문 속 그 형광펜·댓글 자리로 한 번에 (${label})`, async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, width, { bodyDelay: 900 });
    await page.evaluate(() => window.KPTURouter.go('outside'));
    await expect(page.locator('#outsideView')).toBeVisible();
    await noteViewOpen(page, 'comment'); // MENU125b: [노트] 안 [밑줄·댓글] 칸의 [메모]
    await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('basket');
    await tap(page, page.locator(`${MEMOS_BOX} [data-memo-line="${MQ}"] [data-memo-open]`), width);
    await expect(page.locator(`${OUT} .nd-title`)).toHaveText('가상 긴 성명');
    await expect.poll(() => seen(page, OUT, MQ), { timeout: 8000 }).toBe('ok');
    expect(errors).toEqual([]);
  });

  test(`요약 칸 형광펜에 단 메모는 요약 칸 그 자리로 한 번에 — 본문이 늦게 와도 (${label})`, async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, width, { bodyDelay: 900 });
    await tap(page, page.locator(`#noteRows [data-memo-line="${MS}"] [data-memo-open]`), width);
    await expect(page.locator(`${OUT} .nd-title`)).toHaveText('가상 긴 성명');
    const where = () => page.evaluate(([sel, id]) => {
      const line = document.querySelector(`${sel} [data-nd-hl-part="summary"] .hl-memo-line[data-memo-id="${id}"]`);
      if (!line) return 'no-line';
      if (document.querySelector(`${sel} [data-nd-prose] .hl-memo-line[data-memo-id="${id}"]`)) return 'in-body';
      const r = line.getClientRects()[0], mark = document.querySelector(`${sel} [data-nd-hl-part="summary"] mark.hl-mark`)?.getClientRects()[0];
      if (!r || r.top < 0 || r.bottom > innerHeight) return `out ${Math.round(r?.top)}`;
      return mark && mark.top >= 0 ? 'ok' : 'no-mark';
    }, [OUT, MS]);
    await expect.poll(where, { timeout: 8000 }).toBe('ok');
    await page.waitForTimeout(600);
    expect(await where()).toBe('ok');
    expect(errors).toEqual([]);
  });

  test(`저장한 글에 단 형광펜 메모도 본문 속 그 자리로 한 번에 (${label})`, async ({ page }) => {
    test.setTimeout(90000);
    const errors = await start(page, width, { bodyDelay: 900 });
    await tap(page, page.locator(`#noteRows [data-memo-line="${MR}"] [data-memo-open]`), width);
    await expect(page.locator('#readingView [data-rd-detail] .rd-title')).toHaveText('가상 저장 글');
    await expect.poll(() => seen(page, '#readingView', MR), { timeout: 8000 }).toBe('ok');
    await page.goBack();
    await expect(page.locator(`#noteRows [data-memo-line="${MR}"]`)).toBeVisible();
    expect(errors).toEqual([]);
  });
}
