// V91-HL4 형광펜 모아 보기·번역 보기 칠(사용자 2026-12-08 15:19 "형광펜 칠하는게 곧 밑줄 저장이라고? 그건 어디서 볼 수 있는데?",
// 15:23 "분홍이 선택은 되는데 본문에 표시가 안되네 … 번역한 상태라서 그런가?"):
//  ① 칠하기 = 저장: 형광펜 줄도 옛 밑줄 줄과 함께 저장한 글 [밑줄]·노트 [밑줄] 목록·개수에 나온다(가짜 자료: 옛 밑줄 1 + 형광 2 → 3).
//     줄 앞 세로 띠 = 그 형광 색(옛 밑줄은 갈색 띠 그대로). 줄 ⋯ = 메모 달기·원문에서 보기·노트로·복사·삭제, 지우면 두 목록에서 모두 빠진다.
//  ② 번역 보기에서 칠하면 번역 글 위에 바로 보이고(진한 색 포함), 다시 열어 번역 보기로 가면 그대로. 원문(영어) 보기에는 칠하지 않는다(글자가 다름).
//     노트 [밑줄] 목록에서 그 줄을 누르면 번역 보기로 바뀌며 그 자리가 칠해져 있다.
// 서버는 흉내(owner RLS REST — app_news_highlights·app_memos만 기억), 글은 모두 가상.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { clickSheetSub, clickView } from './helpers/shell-navigation.mjs';
import { readPicked } from './helpers/read-switch.mjs';
import { marksTab, MARKS_BOX } from './helpers/note-view.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const A = 'a9140000-0000-4000-8000-000000000001', NT = 'a9140000-0000-4000-8000-0000000000c1';
const EN = 'a9140000-0000-4000-8000-0000000000e1';
const H = n => `b9140000-0000-4000-8000-00000000000${n}`;
const BODY = '첫 문단은 배경이에요.\n\n둘째 문단: 가상 인력 충원 이야기를 짚어 봐요.';

const row = (n, type, id, quote, extra = {}) => ({ id: H(n), source_type: type, source_id: id, quote, quote_prefix: '', quote_suffix: '', memo: null, source_title: type === 'note' ? '가상 노트' : '가상 저장 글',
  source_media: type === 'note' ? '노트' : 'example.com', source_date: null, source_url: type === 'note' ? null : 'https://example.com/a', mark_kind: null, mark_color: null,
  created_at: `2026-12-08T0${9 - n}:00:00Z`, updated_at: `2026-12-08T0${9 - n}:00:00Z`, ...extra });
// 옛 밑줄 1 + 형광 2(진한 분홍·초록).
const seed = () => [
  row(1, 'reading', A, '가상 인력 충원', { mark_kind: 'highlight', mark_color: 'deep_pink' }),
  row(2, 'note', NT, '가상 노트 본', { mark_kind: 'highlight', mark_color: 'green' }),
  row(3, 'reading', A, '첫 문단은 배경', { memo: '옛 밑줄 메모' }),
];

// 사회운동 영어 소식(번역 보기 시험). 번역 줄 수 = 글자 블록 수.
const EN_BLOCKS = [{ t: 'p', text: 'Workers gathered at the plaza this morning.' }, { t: 'p', text: 'They demanded fair wages and safer workplaces.' }];
const KO_TEXT = '노동자들이 오늘 아침 광장에 모였다.\n그들은 공정한 임금과 더 안전한 일터를 요구했다.';
const KO_QUOTE = '공정한 임금과 더 안전한 일터';
const SOURCES = [{ key: 'jacobin', name: 'Jacobin', group: 'foreign', lang: 'en' }];
const DETAIL = { level: 'full', summary: '가상 상세 요약.', key_sentences: [], relevance: null, implications: { kptu: '가상 시사점.', labor: '' }, related: [], generated_at: '2026-10-06T01:00:00Z', context_at: null };
const enPost = () => ({ id: EN, source_key: 'jacobin', kind: 'article', lang: 'en', title: 'A fake strike wave', title_ko: '가상 파업 물결', url: 'https://jacobin.com/2026/12/fake', published_at: '2026-12-06T00:35:00Z', fetched_at: '2026-12-06T00:40:00Z', summary_ko: '가상 요약.', key_sentences: [], has_body: true, author: null, body_ko: null });

async function server(page, { hl = seed() } = {}) {
  const s = { hl, posts: [], deletes: [], memos: [], memoPosts: [], translate: 0 };
  let n = 0;
  const reading = [{ id: A, url: 'https://example.com/a', title: '가상 저장 글', site: 'example.com', saved_at: '2026-11-22T01:00:00Z', read_at: '2026-11-22T02:00:00Z', body_state: 'ok', body_at: '2026-11-22T01:00:10Z', business_area_id: null, updated_at: '2026-11-22T02:00:00Z', body: BODY }];
  const note = { id: NT, workspace_id: 'w', kind: 'note', title: '가상 노트', raw_text: '가상 노트 본문', occurred_at: '2026-11-20T00:00:00Z', created_at: '2026-11-20T00:00:00Z', updated_at: '2026-11-20T00:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: {} };
  const post = enPost();
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method(), q = u.searchParams;
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const body = req.postDataJSON?.() ?? null;
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    const id = (q.get('id') || '').replace(/^eq\./, '');
    if (p === '/functions/v1/outside-feed') {
      if (q.get('action') === 'translate') { s.translate++; const had = !!post.body_ko; post.body_ko = KO_TEXT; return ok({ ok: true, status: had ? 'stored' : 'translated' }); }
      return ok({ ok: true, sources: SOURCES });
    }
    if (p === '/functions/v1/news-feed') return ok({ ok: true, sources: [], limits: {} });
    if (p === '/functions/v1/ai-assist') return body?.kind === 'now_detail' ? ok({ ok: true, kind: 'now_detail', detail: DETAIL, stale: false }) : ok({ ok: true, ran: false, added: 0 });
    if (table === 'app_news_highlights') {
      if (method === 'POST') {
        const r = { ...body, id: 'b9140000-0000-4000-8000-0000000001' + String(++n).padStart(2, '0'), created_at: `2026-12-08T10:${String(n).padStart(2, '0')}:00Z`, updated_at: `2026-12-08T10:${String(n).padStart(2, '0')}:00Z` };
        s.posts.push(body); s.hl.unshift(r); return ok([r], 201);
      }
      if (method === 'DELETE') { s.deletes.push(id); s.hl = s.hl.filter(x => x.id !== id); return route.fulfill({ status: 204 }); }
      return ok(s.hl);
    }
    if (table === 'app_memos') {
      if (method === 'POST') {
        const r = { id: 'c9140000-0000-4000-8000-0000000000' + String(++n).padStart(2, '0'), target_type: body.target_type, target_id: body.target_id, target_title: body.target_title ?? null, body: body.body, quote: body.quote ?? null, kind: body.kind ?? null, created_at: `2026-12-08T11:${String(n).padStart(2, '0')}:00Z`, updated_at: `2026-12-08T11:${String(n).padStart(2, '0')}:00Z` };
        s.memoPosts.push(body); s.memos.unshift(r); return ok([r], 201);
      }
      if (method === 'DELETE') { const had = s.memos.some(m => m.id === id); s.memos = s.memos.filter(m => m.id !== id); return ok(had ? [{ id }] : []); }
      return ok(s.memos);
    }
    if (table === 'app_reading_items') {
      if (method !== 'GET') return ok([]);
      if (q.get('news_article_id') || q.get('outside_article_id')) return ok([]);
      const pick = r => { const { body: b, ...rest } = r; return (q.get('select') || '').includes('body') ? { ...rest, body: b } : rest; };
      return ok((id ? reading.filter(r => r.id === id) : reading).map(pick));
    }
    if (table === 'app_notes' && method === 'GET') return ok([note].filter(x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!id || x.id === id)));
    if (table === 'app_note_folders' || table === 'app_note_comments' || table === 'app_record_links') return ok([]);
    if (table === 'app_outside_articles') return ok(!id || id === EN ? [post] : []);
    if (table === 'app_outside_article_bodies') return ok([{ state: 'ok', reason: null, blocks: EN_BLOCKS }]);
    if (table === 'app_outside_reads' || table === 'app_feed_reads') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table === 'app_outside_sources') return ok(SOURCES.map(x => ({ source_key: x.key, enabled: true, last_ok_at: '2026-12-05T09:07:00Z', last_error: null })));
    if (table === 'app_outside_seen') return ok([{ seen_at: '2026-12-06T00:00:00Z' }]);
    if (table === 'app_now_signals' || table === 'app_outside_now_signals') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table.startsWith('app_news_') || table.startsWith('app_outside_') || table.startsWith('app_now_')) return method === 'GET' ? ok([]) : ok([], 201);
    return route.fallback();
  });
  return s;
}

// 다시 불러온 뒤 앱 준비(라우터·첫 그리기)를 기다린다.
async function reloadReady(page) {
  await page.reload();
  await page.waitForFunction(() => !!window.KPTURouter?.go && document.querySelector('#appView')?.classList.contains('kptu-ui-ready'), null, { timeout: 30000 });
}
const readingRows = page => page.locator(MARKS_BOX + ' .nh-row');
const noteRows = page => page.locator('#basketView [data-nnm] .nh-row');
async function readingMarks(page) {
  await page.evaluate(() => window.KPTURouter.go('reading'));
  await expect(page.locator('#readingView')).toBeVisible();
  // MENU125b: 저장한 글 화면에서 [노트] 안 [밑줄·메모] 칸으로 간다(모아 보기는 노트 화면 한 곳).
  const tab = page.locator('[data-read-bar-item="marks"]:visible');
  await expect(tab).toHaveText('밑줄·메모');
  await tab.click();
  await expect(readPicked(page)).toHaveText('밑줄·메모'); // RBP1: 폰 = 막대 눌린 칸, PC = 왼쪽 고른 줄
  return tab;
}
async function noteMarks(page, n) {
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  const tab = await marksTab(page, 'highlight'); // MENU125b: [밑줄·메모] 칸을 열고 그 안 전환
  await expect(tab).toBeVisible();
  if ((await tab.getAttribute('aria-pressed')) !== 'true') await tab.click();
  await expect(page.locator('[data-nt-chips] [data-hl-group=""]')).toHaveText(`전체 ${n}`);
}
// 줄 앞 띠 색과 그 색 이름의 칠 색(var(--kptu-hl-mark-*)) · 갈색 띠(var(--kptu-warning))를 같은 방법으로 읽는다.
const stripe = loc => loc.locator('.nh-q').evaluate(e => getComputedStyle(e).borderLeftColor);
const cssColor = (page, v) => page.evaluate(v => { const d = document.createElement('div'); d.style.color = `var(${v})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, v);

for (const [label, width] of [['phone-412', 412], ['pc-1280', 1280]]) {
  test(`① 형광 줄도 [밑줄] 모아 보기에 나온다 · 띠 = 형광 색 · ⋯ 삭제하면 두 목록에서 빠짐 (${label})`, async ({ page }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openHome(page);
    const s = await server(page);

    // 저장한 글 [밑줄]: 옛 밑줄 1 + 형광 2 = 3, 새 것이 위.
    await readingMarks(page);
    await expect(readingRows(page)).toHaveCount(3);
    expect(await readingRows(page).locator('.nh-q').allTextContents()).toEqual(['가상 인력 충원', '가상 노트 본', '첫 문단은 배경']);
    // 띠 색: 형광 줄 = 그 형광 색, 옛 밑줄 = 갈색 그대로.
    // V91-HL5(VF12 '옅은 4색 띠 구분이 약함'): 띠는 옅은 칠 색(--kptu-hl-mark-*, 흰 바탕과 거의 같음)이 아니라 그 색의 진한 선 색(--kptu-hl-<색>)이라 네 색이 서로 또렷이 구분된다.
    const [pink, green, brown] = [await cssColor(page, '--kptu-hl-pink'), await cssColor(page, '--kptu-hl-green'), await cssColor(page, '--kptu-warning')];
    expect(new Set([pink, green, brown]).size).toBe(3);
    const lines = await Promise.all(['yellow', 'green', 'blue', 'pink'].map(c => cssColor(page, `--kptu-hl-${c}`)));
    const pales = await Promise.all(['yellow', 'green', 'blue', 'pink'].map(c => cssColor(page, `--kptu-hl-mark-${c}`)));
    expect(new Set(lines).size, '네 색 띠 색이 서로 다름').toBe(4);
    for (let i = 0; i < 4; i++) expect(lines[i], '띠 색은 옅은 칠 색과 다름').not.toBe(pales[i]);
    expect(await stripe(readingRows(page).nth(0))).toBe(pink);
    expect(await stripe(readingRows(page).nth(1))).toBe(green);
    expect(await stripe(readingRows(page).nth(2))).toBe(brown);
    await expect(readingRows(page).nth(2).locator('.nh-memo')).toContainText('옛 밑줄 메모');

    // 노트 [밑줄]: 같은 3개. 형광 줄 ⋯ = 메모 달기 · 원문에서 보기 · 노트로 · 복사 · 삭제.
    await noteMarks(page, 3);
    await expect(noteRows(page)).toHaveCount(3);
    await noteRows(page).first().locator('[data-nh-more]').click();
    const menu = page.locator('#hlMarkMenu');
    await expect(menu.locator('button:visible')).toHaveText(['메모 달기', '원문에서 보기', '노트로 이어 쓰기', '연결하기', '복사', '삭제']);
    // [메모 달기] → 메모 표에 그 칠의 글과 함께 → 줄에 메모가 보인다.
    await menu.locator('[data-hl-menu="pen-memo"]').click();
    await page.locator('#kptuAskField').fill('형광 줄 메모');
    await page.locator('#kptuAskField').press('Control+Enter');
    await expect.poll(() => s.memoPosts.length).toBe(1);
    expect(s.memoPosts[0]).toMatchObject({ target_type: 'reading', target_id: A, body: '형광 줄 메모', quote: '가상 인력 충원' });
    await expect(noteRows(page).first().locator('.nh-memo')).toContainText('형광 줄 메모');

    // ⋯ [삭제] → 지운다(확인 없이, 되돌리기 알림) — 그 줄에 붙은 메모도 함께. 노트·저장한 글 두 목록에서 모두 빠진다.
    await noteRows(page).first().locator('[data-nh-more]').click();
    await menu.locator('[data-hl-menu="erase"]').click();
    await expect.poll(() => s.deletes).toEqual([H(1)]);
    await expect.poll(() => s.memos.length).toBe(0);
    await expect(noteRows(page)).toHaveCount(2);
    await expect(page.locator('[data-nt-chips] [data-hl-group=""]')).toHaveText('전체 2');
    await readingMarks(page);
    await expect(readingRows(page)).toHaveCount(2);
    expect(await readingRows(page).locator('.nh-q').allTextContents()).toEqual(['가상 노트 본', '첫 문단은 배경']);

    // 형광 줄을 누르면 그 글 그 자리(형광 그대로 칠함) — 노트 형광은 그 노트, 저장한 글 형광은 저장한 글 보기.
    s.hl.unshift(row(4, 'reading', A, '이야기를 짚어', { mark_kind: 'highlight', mark_color: 'deep_blue' }));
    await reloadReady(page);
    await readingMarks(page);
    await readingRows(page).first().locator('[data-nh-open]').click();
    const detail = page.locator('#readingView [data-rd-detail]');
    await expect(detail.locator('.rd-title')).toHaveText('가상 저장 글');
    await expect(detail.locator('[data-rd-prose] mark.hl-pen.hl-c-deep-blue')).toHaveText('이야기를 짚어');
    expect(errors).toEqual([]);
  });
}

// ---------- ② 번역 보기에서 칠하기 ----------
const root = page => page.locator('#outsideRoot');
const nd = page => root(page).locator('[data-now-detail] .nd');
const prose = page => nd(page).locator('[data-nd-prose]');
const bar = page => page.locator('div[data-hl-bar]');
async function openEnglish(page, width, translated = false) {
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, 'outside');
  } else await clickView(page, 'outside');
  await expect(page.locator('#outsideView')).toBeVisible();
  await pickNowGroup(page, 'movement');
  const intl = root(page).locator('[data-os-list] details[data-os-intl]');
  if (!(await intl.evaluate(d => d.open))) await intl.locator('> summary').click();
  await root(page).locator(`[data-os-list] [data-nw-key="outside:${EN}"] .now-open`).click();
  // V91-TT3 READ-번역기본: 서버에 번역본이 저장된 글은 처음부터 번역 보기로 열린다.
  if (translated) await expect(prose(page)).toHaveAttribute('data-nd-translated', '');
  else await expect(prose(page).locator('p').first()).toHaveText(EN_BLOCKS[0].text);
}
async function translate(page) {
  await nd(page).locator('[data-nd-translate]').click();
  await expect(prose(page)).toHaveAttribute('data-nd-translated', '');
  await expect(prose(page).locator('p').nth(1)).toHaveText(KO_TEXT.split('\n')[1]);
}
// 고른 범위를 만든다(headless는 길게 눌러 고르기 손잡이를 띄우지 않는다 — 고른 범위는 선택 API, 줄은 selectionchange로 뜬다).
async function pick(page, text, nth) {
  await page.evaluate(({ t, nth }) => {
    const p = document.querySelectorAll('#outsideRoot [data-now-detail] [data-nd-prose] p')[nth];
    const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT), nodes = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) nodes.push(n);
    const full = nodes.map(n => n.data).join(''), at = full.indexOf(t);
    const pos = k => { let a = 0; for (const n of nodes) { if (k <= a + n.data.length) return [n, k - a]; a += n.data.length; } return null; };
    const r = document.createRange(); r.setStart(...pos(at)); r.setEnd(...pos(at + t.length));
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, { t: text, nth });
  await expect(bar(page)).toBeVisible();
}

for (const [label, width] of [['phone-412', 412], ['pc-1280', 1280]]) {
  test(`② 번역 보기에서 칠하면 바로 보이고 다시 열어도 그대로 · 원문 보기엔 칠하지 않음 · 목록에서 누르면 번역 보기 그 자리 (${label})`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await openHome(page);
    const s = await server(page, { hl: [] });
    await openEnglish(page, width);
    await translate(page);

    // 번역 글을 골라 진한 분홍 → 서버에 한국어 글·번역 글 기준 앞뒤 글, 번역 글 위에 바로 그 색.
    await pick(page, KO_QUOTE, 1);
    await bar(page).getByRole('button', { name: '형광펜 진한 분홍' }).click();
    await expect.poll(() => s.posts.length).toBe(1);
    expect(s.posts[0]).toMatchObject({ source_type: 'outside', source_id: EN, quote: KO_QUOTE, mark_kind: 'highlight', mark_color: 'deep_pink', quote_prefix: expect.stringMatching(/모였다\.그들은 $/), quote_suffix: '를 요구했다.' }); // 앞뒤 글 = 번역 글 기준
    const mark = prose(page).locator('mark.hl-pen');
    await expect(mark).toHaveText(KO_QUOTE);
    await expect(mark).toHaveClass(/hl-c-deep-pink/);
    await expect(prose(page).locator('p').nth(1)).toHaveText(KO_TEXT.split('\n')[1]); // 글자는 그대로

    // 원문(영어) 보기로 돌리면 칠은 없다(다른 글자). 다시 번역 보기로 가면 그대로.
    await nd(page).locator('[data-nd-translate]').click();
    await expect(prose(page)).not.toHaveAttribute('data-nd-translated', '');
    await expect(prose(page).locator('mark.hl-mark')).toHaveCount(0);
    await nd(page).locator('[data-nd-translate]').click();
    await expect(prose(page).locator('mark.hl-pen')).toHaveText(KO_QUOTE);

    // 다시 불러와 열면 번역해 둔 글이라 처음부터 번역 보기 → 칠은 그대로(서버 줄). 다시 불러오면 같은 글이 이미 열려 있을 수 있다(주소에 남은 보기).
    await reloadReady(page);
    try { await expect(prose(page)).toHaveAttribute('data-nd-translated', '', { timeout: 8000 }); } catch { await openEnglish(page, width, true); }
    await expect(prose(page)).toHaveAttribute('data-nd-translated', '');
    await expect(prose(page).locator('mark.hl-pen')).toHaveText(KO_QUOTE);
    await expect(prose(page).locator('mark.hl-pen')).toHaveClass(/hl-c-deep-pink/);

    // 노트 [밑줄] 목록에 나오고, 누르면 그 글이 번역 보기로 열려 그 자리가 칠해져 있다.
    await reloadReady(page);
    await noteMarks(page, 1);
    await expect(noteRows(page).first().locator('.nh-q')).toHaveText(KO_QUOTE);
    await noteRows(page).first().locator('[data-nh-open]').click();
    await expect(page.locator('#outsideView')).toBeVisible();
    await expect(prose(page)).toHaveAttribute('data-nd-translated', '');
    await expect(prose(page).locator('mark.hl-pen')).toHaveText(KO_QUOTE);
    expect(errors).toEqual([]);
  });
}
