import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { marksTab } from './helpers/note-view.mjs';

// NOTE-밑줄탭(2026-11-30 사용자 "밑줄도 메모처럼 따로 탭을 만들어 주는 게 어때요? 그리고 폴더에서는 밑줄이랑 메모를 빼는 거죠" →
// 시안 ①②③ → "밑줄은 지금이 좋아 유지 / 메모 보기는 1번 좋아 / 폴더보기 ㅇ", docs/design/approved/note-highlight-tab.md):
// - 보기 바꾸기 [폴더][목록][보드][태그][메모][밑줄][달력] — 폰 412·접은 폴드 344·PC 1280 모두 한 줄, 넘침 없음, 화면 열 때 단추 수가 바뀌지 않는다.
// - [밑줄] 보기 = 옛 [폴더] › '밑줄' 줄 목록 그대로(같은 줄 부품 highlightRowHtml·출처 꼬리표·⋯ 메뉴), 위 출처 칩(개수)으로 거르기, 누르면 원문 그 자리.
// - [폴더] 아래 상자에는 '밑줄'·'메모' 줄 없음 — '휴지통'은 그대로, 운영자(News 기능)면 '저장한 글'도.
// - 옛 자리 주소(?folder=news-hl)로 와도 [밑줄] 보기로 연다.
// 이름·글은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const N1 = 'e5000000-0000-4000-8000-000000000001', N2 = 'e5000000-0000-4000-8000-000000000002';
const H = n => `e6000000-0000-4000-8000-00000000000${n}`;
const VIEWS = ['폴더', '목록', '태그']; // MENU125b: 보드·달력·밑줄·댓글은 [노트] 안 6칸의 칸

async function fixture(page, width, { features } = {}) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [], counts = [];
  page.on('pageerror', e => errors.push(e.message));
  // 화면 열 때 보기 단추 수가 바뀌는지: 보기 줄이 생기는 순간부터 단추 수를 모두 적는다.
  await page.addInitScript(() => {
    window.__nvCounts = [];
    new MutationObserver(() => {
      const s = document.querySelector('.nv-switch');
      if (!s) return;
      const n = [...document.querySelectorAll('.nv-switch [data-note-view]')].length;
      if (window.__nvCounts.at(-1) !== n) window.__nvCounts.push(n);
    }).observe(document, { childList: true, subtree: true });
  });
  await openHome(page, features ? { features } : {});
  const row = (id, title, raw_text, at) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {} });
  const notes = [
    row(N1, '가상 강의 노트', '첫 문단은 가상 이야기다.\n\n둘째 문단에 가상 밑줄 문장이 있다.', '2026-10-16T01:00:00Z'),
    row(N2, '가상 회의 노트', '안건은 가상 예산이다.', '2026-10-12T01:00:00Z'),
  ];
  const hl = [
    { id: H(1), source_type: 'note', source_id: N1, quote: '가상 밑줄 문장', quote_prefix: '둘째 문단에 ', quote_suffix: '이 있다', memo: null, source_title: '가상 강의 노트', source_media: '노트', source_date: '2026-10-16T01:00:00Z', source_url: null, created_at: '2026-10-20T01:00:00Z', updated_at: '2026-10-20T01:00:00Z' },
    { id: H(2), source_type: 'note', source_id: N2, quote: '지금은 없는 옛 문장', quote_prefix: '', quote_suffix: '', memo: '가상 메모', source_title: '가상 회의 노트', source_media: '노트', source_date: '2026-10-12T01:00:00Z', source_url: null, created_at: '2026-10-19T01:00:00Z', updated_at: '2026-10-19T01:00:00Z' },
    { id: H(3), source_type: 'news', source_id: 'a5000000-0000-4000-8000-000000000001', quote: '가상 기사 밑줄', quote_prefix: '', quote_suffix: '', memo: null, source_title: '가상 기사', source_media: '가상일보', source_date: '2026-10-10T00:00:00Z', source_url: 'https://example.org/a', created_at: '2026-10-18T01:00:00Z', updated_at: '2026-10-18T01:00:00Z' },
  ];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams;
    const pick = x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'));
    return r.request().method() === 'GET' ? r.fulfill({ json: notes.filter(pick).slice(Number(q.get('offset') || 0)) }) : r.fulfill({ status: 500, json: {} });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [{ id: 'f5000000-0000-4000-8000-000000000001', workspace_id: 'w', name: '가상 폴더', parent_id: null, sort_order: 0, color: null, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' }] }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_highlights', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(hl) }) : r.fulfill({ status: 500, json: {} }));
  await routeMemos(page, { memos: [] });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 2');
  return { errors, counts };
}
const press = async (page, l, width) => { await expect(l).toBeVisible(); if (width < 761) await l.tap(); else await l.click(); };
const tab = (page, v) => page.locator(`.nv-switch [data-note-view="${v}"]`);
const box = page => page.locator('#basketView [data-nnm]');
const specialRows = (page, width) => page.locator(`${width < 600 ? '#noteRows' : '[data-nx-tree]'}`);

for (const width of [344, 412, 1280]) {
  test(`보기 단추 한 줄·넘침 없음·열 때 수 그대로, [폴더]에 밑줄·댓글 줄 없음, [밑줄] 보기 = 같은 밑줄 줄·출처 칩·누르면 원문 그 자리 (${width})`, async ({ page }) => {
    const { errors } = await fixture(page, width);
    // ④ 보기 단추: 차례·한 줄·화면 폭 안(폰 아래 줄은 양옆 12px 여백 안).
    await expect(page.locator('.nv-switch [data-note-view]:visible')).toHaveText(VIEWS);
    const sw = await page.evaluate(() => {
      const bs = [...document.querySelectorAll('.nv-switch [data-note-view]')].filter(b => b.offsetWidth).map(b => b.getBoundingClientRect());
      return { tops: [...new Set(bs.map(r => Math.round(r.top)))], left: Math.min(...bs.map(r => r.left)), right: Math.max(...bs.map(r => r.right)), vw: innerWidth, doc: document.documentElement.scrollWidth,
        font: getComputedStyle(document.querySelector('.nv-switch [data-note-view]')).fontSize, h: bs[0].height };
    });
    expect(sw.tops, '한 줄').toHaveLength(1);
    expect(sw.left).toBeGreaterThanOrEqual(0);
    expect(sw.right).toBeLessThanOrEqual(sw.vw);
    expect(sw.doc, '가로 넘침 없음').toBeLessThanOrEqual(sw.vw);
    expect(sw.font, '글자 크기는 기준값 그대로(여백만 줄임)').toBe(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ds-compact-text').trim()));
    expect(await page.evaluate(() => window.__nvCounts)).toEqual([5]); // [폴더|목록|태그] + 감춘 [밑줄|메모]

    // ② [폴더] 아래 상자: '밑줄'·'메모' 줄 없음, '휴지통'·'저장한 글'(운영자 기본) 있음.
    const list = specialRows(page, width);
    await expect(list.locator('[data-nx-trash-item]')).toBeVisible();
    await expect(list.locator('[data-nx-news-item="news-saved"]')).toBeVisible();
    await expect(list.locator('[data-nx-news-item="news-hl"], [data-nx-memo-item], [data-nx-memos]')).toHaveCount(0);
    // PC·폴드 왼쪽 나무는 따로 선 상자(이름도 남은 줄에 맞게), 폰은 폴더 상자 안 얇은 구분 줄 뒤.
    if (width >= 600) await expect(page.locator('[data-nx-tree] [data-nx-box="more"]')).toHaveAttribute('aria-label', '저장한 글·휴지통');
    else await expect(page.locator('#noteRows .nnm-sep')).toHaveCount(1);

    // ① [밑줄] 보기: 위 출처 칩(개수), 아래 같은 밑줄 줄(꼬리표·고른 글·'원문이 바뀌었어요'), 머리·폴더 상자 없음.
    await press(page, await marksTab(page, 'highlight'), width); // MENU125b: [밑줄·댓글] 칸 안 [밑줄]
    await expect(tab(page, 'highlight')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-nt-chips] [data-hl-group]')).toHaveText(['전체 3', '노트 2', '읽을 거리 1']);
    const rows = box(page).locator('.nh-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.locator('.nh-src')).toHaveText(['노트', '노트', '읽을 거리']);
    await expect(rows.first().locator('.nh-q')).toHaveText('가상 밑줄 문장');
    await expect(box(page).locator(`[data-nh-row="${H(2)}"] [data-nh-gone]`)).toHaveText('원문이 바뀌었어요');
    await expect(box(page).locator(`[data-nh-row="${H(1)}"] [data-nh-gone]`)).toHaveCount(0);
    await expect(rows.first().locator('[data-nh-more]')).toBeVisible();
    await expect(page.locator('[data-nx-tree]:visible, #noteRows .ft-box, [data-nnm-focus], .nnm-head')).toHaveCount(0);
    // 칩 거르기.
    await press(page, page.locator('[data-hl-group="feed"]'), width);
    await expect(rows).toHaveCount(1);
    await expect(page.locator('[data-hl-group="feed"]')).toHaveAttribute('aria-pressed', 'true');
    await press(page, page.locator('[data-hl-group="note"]'), width);
    await expect(rows).toHaveCount(2);
    // 누르면 그 노트가 열리고 그 밑줄이 칠해져 있다.
    await press(page, box(page).locator(`[data-nh-row="${H(1)}"] [data-nh-open]`), width);
    const read = page.locator('#basketView [data-basket-read-text]');
    await expect(read).toBeVisible();
    await expect(read.locator(`mark.hl-mark[data-hl-id="${H(1)}"]`)).toHaveText('가상 밑줄 문장');
    await expect(read.locator(`mark.hl-mark[data-hl-id="${H(1)}"]`)).toBeInViewport();
    expect(errors).toEqual([]);
  });
}

test('[밑줄] 같은 줄 모양: 옛 [폴더] › 밑줄 목록과 같은 부품(.nh-list .nh-row, 고른 글·메타 두 줄) (412)', async ({ page }) => {
  const { errors } = await fixture(page, 412);
  await (await marksTab(page, 'highlight')).tap();
  const look = await box(page).locator('.nh-row').first().evaluate(r => {
    const o = r.querySelector('.nh-open'), q = r.querySelector('.nh-q'), m = r.querySelector('.nh-meta');
    const cs = getComputedStyle(o);
    return { inList: !!r.closest('.nh-list.nw-card'), dir: cs.flexDirection, align: cs.textAlign, border: parseFloat(cs.borderTopWidth), metaBelow: m.getBoundingClientRect().top >= q.getBoundingClientRect().bottom - 1 };
  });
  expect(look).toEqual({ inList: true, dir: 'column', align: 'left', border: 0, metaBelow: true });
  expect(errors).toEqual([]);
});

test('운영자 기능이 없으면 [폴더] 아래 상자는 휴지통만, [밑줄] 보기에는 노트 밑줄만 (412)', async ({ page }) => {
  const { errors } = await fixture(page, 412, { features: [] });
  await expect(page.locator('#noteRows [data-nx-trash-item]')).toBeVisible();
  await expect(page.locator('#noteRows [data-nx-news-item], #noteRows [data-nx-memo-item]')).toHaveCount(0);
  await (await marksTab(page, 'highlight')).tap();
  await expect(page.locator('[data-hl-group]')).toHaveText(['전체 2', '노트 2']);
  await expect(box(page).locator('.nh-row')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('옛 자리 주소(?folder=news-hl)로 들어와도 [밑줄] 보기로 연다 (1280)', async ({ page }) => {
  const { errors } = await fixture(page, 1280);
  // 주소에 옛 자리를 적고 새로 열기(새로고침) — 노트 화면이 주소의 자리로 들어간다.
  await page.evaluate(() => window.KPTURouter.setPlace('basket', { folder: 'news-hl' }));
  expect(page.url()).toContain('news-hl');
  await page.reload();
  await expect(tab(page, 'highlight')).toHaveAttribute('aria-pressed', 'true', { timeout: 20000 });
  await expect(box(page).locator('.nh-row')).toHaveCount(3);
  expect(errors).toEqual([]);
});

test('폰 밀기: [밑줄·댓글] 칸 안에서 [메모] → [밑줄], 더 밀어도 칸 밖(달력)으로 안 간다, 되밀면 [메모] (412)', async ({ page }) => {
  const { errors } = await fixture(page, 412);
  await (await marksTab(page, 'comment')).tap();
  const swipe = dx => page.locator('[data-nx-body]').evaluate((el, dx) => {
    const r = el.getBoundingClientRect(), x = 206, y = r.top + 60;
    const fire = (type, cx, key) => { const e = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(e, key, { value: [{ clientX: cx, clientY: y }] }); if (key === 'changedTouches') Object.defineProperty(e, 'touches', { value: [] }); el.dispatchEvent(e); };
    fire('touchstart', x, 'touches'); fire('touchend', x + dx, 'changedTouches');
  }, dx);
  // 밀기 뒤 잠깐(400ms) 다시 밀기를 막는 시계를 넘긴다(시험 시계는 멈춰 있다 — note-calendar.spec과 같은 방법).
  let tick = Date.parse('2026-10-06T01:00:00Z');
  const later = async () => { tick += 5000; await page.clock.setFixedTime(new Date(tick)); };
  await swipe(120); // 오른쪽으로 밀기 = 앞 보기 — [메모] → [밑줄]
  await expect(tab(page, 'highlight')).toHaveAttribute('aria-pressed', 'true');
  await expect(box(page).locator('.nh-row')).toHaveCount(3);
  await later();
  await swipe(120); // MENU125b: 밀기는 한 칸 안 보기 사이만 — 더 밀어도 칸 밖으로 안 간다
  await expect(tab(page, 'highlight')).toHaveAttribute('aria-pressed', 'true');
  await later();
  await swipe(-120); // 왼쪽으로 밀기 = 다음 보기 — [밑줄] → [메모]
  await expect(tab(page, 'comment')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});
