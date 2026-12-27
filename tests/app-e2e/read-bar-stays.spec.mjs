// RLB1(2026-12-10 사용자 신고, 요청 4014): [읽기] 아래 막대 [읽을 거리 · 저장한 글 · 밑줄 · 메모]에서 [밑줄]을 누르면 아래 막대와 앱 하단바가
// 둘 다 사라지던 고장(RTB2 뒤). 네 화면을 막대로 차례로 눌러도 막대·하단바(폰)는 늘 보이고, 글 상세를 열 때만 막대가 빠졌다가 뒤로 하면 돌아온다.
// 함께(사용자 결정): 머리 제목은 네 화면 모두 '읽기' 고정, 읽을 거리 화면만 옆에 작은 '전체 ▾'(전체·추천·아스날·돌아보기).
// 밑줄·메모·저장한 글은 실제처럼 줄이 여럿 있는 상태(가짜 서버, 글·주소·이름은 모두 예시).
import { test, expect } from '@playwright/test';
import { start } from './helpers/news-server.mjs';
import { clickSheetSub, openReadPlace } from './helpers/shell-navigation.mjs';
import { readPicked } from './helpers/read-switch.mjs';
import { noteViewOpen, MARKS_BOX, MEMOS_BOX } from './helpers/note-view.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const rid = n => `a6849000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const hid = n => `b6849000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const WIDTHS = [412, 1280];
const phone = width => width <= 760;

async function savedServer(page) {
  const rows = Array.from({ length: 30 }, (_, i) => ({
    id: rid(i + 1), url: `https://example.com/${i + 1}`, title: `예시 글 ${i + 1}`, site: 'example.com',
    saved_at: `2026-11-2${i % 3}T0${i % 9}:00:00Z`, read_at: null, body_state: 'ok', body: '예시 본문 첫 줄.\n\n예시 본문 둘째 줄.',
    body_at: '2026-11-21T01:00:10Z', business_area_id: null, updated_at: '2026-11-21T01:00:10Z',
  }));
  const marks = Array.from({ length: 40 }, (_, i) => ({
    id: hid(i + 1), source_type: 'reading', source_id: rid((i % 30) + 1), quote: `예시 밑줄 ${i + 1} — 가상의 긴 문장을 칠해 둔 자리예요.`, quote_prefix: '', quote_suffix: '',
    memo: i % 4 ? null : `예시 메모 ${i + 1}`, source_title: `예시 글 ${(i % 30) + 1}`, source_media: 'example.com', source_date: null, source_url: 'https://example.com/a',
    mark_kind: i % 2 ? 'highlight' : null, mark_color: i % 2 ? 'green' : null,
    created_at: `2026-12-0${(i % 9) + 1}T01:00:00Z`, updated_at: `2026-12-0${(i % 9) + 1}T01:00:00Z`,
  }));
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url());
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    const one = (u.searchParams.get('id') || '').replace(/^eq\./, '');
    if (u.pathname === '/rest/v1/app_reading_items') {
      if (req.method() === 'PATCH') { const r = rows.find(x => x.id === one); if (r) Object.assign(r, req.postDataJSON()); return ok(r ? [r] : []); }
      return ok(one ? rows.filter(x => x.id === one) : rows);
    }
    if (u.pathname === '/rest/v1/app_news_highlights' && req.method() === 'GET') return ok(marks);
    return route.fallback();
  });
}

const bar = page => page.locator('[data-read-bar]');
// 누르는 칸: 폰 = 아래 막대 칸, PC = 왼쪽 [읽기] 아래 줄(RBP1 — PC 틀에는 막대가 없다, 같은 길).
const barItem = (page, item) => page.locator(`[data-read-bar-item="${item}"]:visible`);
const tabs = page => page.locator('#appView > .mobile-tabs');
const title = (page, width) => page.locator(phone(width) ? '[data-mobile-view-name]' : '[data-topline-where] li:last-child');
const pick = page => page.locator('[data-read-pick]:visible');
const current = page => page.evaluate(() => window.KPTURouter?.current);

// 막대·하단바(폰)가 실제로 화면 안에 보이는지(고정 자리가 풀려 문서 끝으로 밀려도 실패한다).
async function barsShown(page, width, pressed) {
  await expect(readPicked(page)).toHaveText([pressed]);
  if (!phone(width)) { await expect(bar(page)).toHaveCount(0); return; } // RBP1: PC 틀은 막대 없음
  await expect(bar(page)).toBeVisible();
  await expect(bar(page).locator('[aria-pressed="true"]')).toHaveText([pressed]);
  const vh = page.viewportSize().height;
  const b = await bar(page).boundingBox();
  expect(b && b.y >= 0 && b.y + b.height <= vh + 0.5).toBe(true);
  if (phone(width)) {
    await expect(tabs(page)).toBeVisible();
    const t = await tabs(page).boundingBox();
    expect(t && t.y + t.height <= vh + 0.5 && t.y > vh - 80).toBe(true);
    expect(await page.evaluate(() => document.body.classList.contains('kptu-mobile-keyboard'))).toBe(false);
  }
}
async function titleIs(page, width, { pickText, noteSide = false }) {
  const t = title(page, width);
  if (noteSide) { await expect(t).toContainText('노트'); await expect(pick(page)).toHaveCount(0); return; } // MENU125b: 밑줄·메모는 노트 화면 안이라 제목이 '노트'
  await expect(t.locator('.read-title-name')).toHaveText('읽기');
  if (pickText) await expect(pick(page)).toHaveText(pickText);
  else await expect(pick(page)).toHaveCount(0);
}

for (const width of WIDTHS) {
  test(`${width}: 네 화면을 막대로 차례로 눌러도 막대·하단바가 늘 보이고, 제목은 '읽기'(읽을 거리만 '추천 ▾'), 글 상세만 막대를 뺐다가 뒤로 하면 돌아온다`, async ({ page }) => {
    test.setTimeout(150000);
    const { errors } = await start(page, width);
    await savedServer(page);
    if (phone(width)) { await page.locator('#mobileMenuTab').click(); await clickSheetSub(page, 'outside'); }
    else { await page.locator('#appView>.app-nav [data-nav-sub="note"] [data-read-bar-item="feed"]').click(); await openReadPlace(page, 'outside'); }
    await expect.poll(() => current(page)).toBe('outside');
    await barsShown(page, width, '읽을 거리');
    await titleIs(page, width, { pickText: '전체' });

    for (let round = 0; round < 2; round++) {
      await barItem(page, 'saved').click();
      await expect.poll(() => current(page)).toBe('reading');
      await expect(page.locator('#readingView .rd-row')).toHaveCount(30);
      await barsShown(page, width, '저장한 글');
      await titleIs(page, width, {});

      await noteViewOpen(page, 'highlight');
      await expect(page.locator(MARKS_BOX + ' .nh-row')).toHaveCount(40);
      await barsShown(page, width, '밑줄·메모');
      await titleIs(page, width, { noteSide: true });

      await noteViewOpen(page, 'comment');
      await expect(page.locator(MEMOS_BOX)).toBeVisible();
      await barsShown(page, width, '밑줄·메모');
      await titleIs(page, width, { noteSide: true });

      await barItem(page, 'feed').click(); // P10: 막대로 들어오면 늘 추천
      await expect.poll(() => current(page)).toBe('recs');
      await barsShown(page, width, '읽을 거리');
      await titleIs(page, width, { pickText: '추천' });
    }

    // 글 상세: 저장한 글에서 글을 열면 폰에서는 그때만 막대가 빠지고(하단바는 그대로), 뒤로 하면 돌아온다.
    await barItem(page, 'saved').click();
    await expect.poll(() => current(page)).toBe('reading');
    await page.locator('#readingView .rd-row').first().click();
    await expect(page.locator('#readingView [data-rd-prose]')).toBeVisible();
    if (phone(width)) {
      await expect(bar(page)).toBeHidden();
      await expect(tabs(page)).toBeVisible();
      await page.goBack();
      await expect(page.locator('#readingView [data-rd-prose]')).toBeHidden();
    }
    await barsShown(page, width, '저장한 글');
    expect(errors).toEqual([]);
  });
}
