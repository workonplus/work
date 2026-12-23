// S61-51a NEWS-밑줄모으기 남은 것: News [밑줄] 탭에서 텔레그램 원문 밑줄을 누르면 텔레그램 화면에서 그 방·날·소식 원문을 열고
// 그 밑줄 자리로 옮기고 잠깐 밝힌다(뉴스·사회운동 원문과 같은 revealMark). 6줄로 접힌 긴 글 안의 밑줄이면 그 줄을 펼친다.
// 뒤로가기 한 번이면 News [밑줄] 탭. 서버는 모두 흉내이고 방·사람·글은 지어낸 것이다.
// RTB2(2026-12-10): 옛 News [밑줄] 탭은 [읽기] 아래 막대 [밑줄](저장한 글 화면의 모아 보기)이 되었다 — 같은 길·같은 잠금 한 줄을 그 목록에서 지킨다.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { noticeText } from './helpers/small-notice.mjs';
import { installTgServer, telegramRows, T } from './helpers/tg-room-day-server.mjs';
import { clickSheetSub, clickView } from './helpers/shell-navigation.mjs';
import { readPicked } from './helpers/read-switch.mjs';
import { MARKS_BOX } from './helpers/note-view.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const QUOTE = '다음 주 화요일 두 시로 잡혔어요';
// 긴 글(6줄 접힘) 맨 끝의 밑줄.
const LONG_TAIL = '마지막 줄에 남긴 가상 결정 사항';
const LONG = '10:00 A: ' + Array.from({ length: 12 }, (_, i) => `가상 회의 내용 ${i + 1}번째 문단입니다.`).join('\n') + '\n' + LONG_TAIL;
const LONG_ID = '70000000-0000-4000-8000-0000000000aa';
const hl = (n, o) => ({ id: `b4000000-0000-4000-8000-00000000000${n}`, source_type: 'telegram', quote_prefix: '', quote_suffix: '', memo: null, source_media: '텔레그램', source_url: '', created_at: `2026-10-06T0${n}:00:00Z`, updated_at: `2026-10-06T0${n}:00:00Z`, ...o });
const HLS = [
  hl(2, { source_id: LONG_ID, quote: LONG_TAIL, source_title: '가상지부 단톡', source_date: '2026-10-06T05:00:00Z' }),
  hl(1, { source_id: T.a1, quote: QUOTE, quote_prefix: '09:40 A (전달): ', source_title: '가상지부 단톡', source_date: '2026-10-06T00:31:00Z' }),
];

async function fixture(page, width, { locked = false } = {}) {
  await page.setViewportSize({ width, height: 760 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const items = telegramRows();
  items.push({ ...items[0], id: LONG_ID, occurred_at: '2026-10-06T05:00:00Z', title: '긴 회의', summary: '가상 긴 회의 정리.', raw_count: 13, raw_text: LONG });
  await openHome(page, { beforeLoad: async () => {
    await page.route(SB + '/**', route => {
      const u = new URL(route.request().url()), p = u.pathname;
      const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
      if (p === '/functions/v1/outside-feed') return ok({ ok: true, sources: [] });
      if (p === '/functions/v1/news-feed') return ok({ ok: true, sources: [], limits: {} });
      const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
      if (table === 'app_news_highlights') return ok(HLS);
      if (table.startsWith('app_now_') || table.startsWith('app_news_') || table.startsWith('app_outside_') || table === 'app_feed_reads' || table === 'app_feed_bodies') return ok([]);
      return route.fallback();
    });
    for (const t of ['app_tg_senders', 'app_tg_day_senders']) await page.route(u => u.origin === SB && u.pathname === '/rest/v1/' + t, r => r.fulfill({ json: [] }));
    await installTgServer(page, { items });
    if (locked) await page.route(SB + '/rest/v1/rpc/app_lock_read*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ has_pin: true, features: ['telegram'], relock: '5m', left: 5, blocked_until: null }) }));
  } });
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 → 읽을 거리
  } else await clickView(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 = 첫 하위 [읽을 거리](좁은 PC 칸에서는 하위 줄 [읽을 거리]가 칸 머리와 같은 곳이라 안 보임)
  await expect(page.locator('#outsideView')).toBeVisible();
  await page.locator('[data-read-bar-item="marks"]:visible').click();
  await expect(page.locator(MARKS_BOX)).toBeVisible();
  await expect(page.locator(MARKS_BOX + ' [data-nh-row]')).toHaveCount(locked ? 0 : 2);
  return errors;
}
const back = (page, width) => (width <= 760 ? page.evaluate(() => window.KPTURouter.back()) : page.goBack());
const row = (page, quote) => page.locator(MARKS_BOX + ' [data-nh-row]').filter({ hasText: quote }).locator('[data-nh-open]');

for (const width of [412, 1280]) {
  test(`${width}: [밑줄] 탭의 텔레그램 밑줄 → 그 소식 원문의 그 자리, 뒤로가기 한 번 → [밑줄] 탭`, async ({ page }) => {
    test.setTimeout(60000);
    const errors = await fixture(page, width);
    await row(page, QUOTE).click();
    await expect(page.locator('#telegramView')).toBeVisible();
    const item = page.locator(`#tgDetail [data-tg-di="${T.a1}"]`);
    await expect(item.locator('[data-tg-raw]')).toBeVisible();
    const mark = item.locator('[data-tg-raw] mark.hl-mark');
    await expect(mark).toHaveText(QUOTE);
    await expect(mark).toBeInViewport();
    await expect(mark).toBeFocused();
    // 잠깐 밝힘(공용 [data-journal-flash])은 끝나면 사라지고 노란 밑줄만 남는다.
    await expect(mark).not.toHaveAttribute('data-journal-flash', /.*/, { timeout: 5000 });
    await back(page, width);
    await expect(page.locator('#basketView')).toBeVisible();
    await expect(readPicked(page)).toHaveText('밑줄·메모'); // 폰 = 아래 막대 눌린 칸, PC = 왼쪽 [읽기] 아래 고른 줄(RBP1)
    await expect(row(page, QUOTE)).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('412: 6줄로 접힌 긴 원문 끝의 밑줄이면 그 줄을 펼치고 그 자리로', async ({ page }) => {
  test.setTimeout(60000);
  const errors = await fixture(page, 412);
  await row(page, LONG_TAIL).click();
  const item = page.locator(`#tgDetail [data-tg-di="${LONG_ID}"]`);
  const mark = item.locator('[data-tg-raw] mark.hl-mark');
  await expect(mark).toHaveText(LONG_TAIL);
  await expect(item.locator('[data-tg-rt-more]')).toHaveAttribute('aria-expanded', 'true');
  await expect(mark).toBeInViewport();
  expect(errors).toEqual([]);
});

test('412: 원래 소식이 없어졌으면 알림만, 화면은 [밑줄] 탭 그대로', async ({ page }) => {
  const errors = await fixture(page, 412);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_feed_items', r => r.fulfill({ json: [] }));
  await row(page, QUOTE).click();
  await expect.poll(() => noticeText(page)).toContain('원래 글을 찾지 못했어요');
  await expect(page.locator(MARKS_BOX)).toBeVisible();
  expect(errors).toEqual([]);
});

// SEC-기능PIN잠금(S67-14): 텔레그램 소식을 잠갔고 아직 안 풀었으면 [밑줄] 탭의 텔레그램 밑줄은 글 대신 '잠김' 한 줄(몇 줄인지만).
test('412: 텔레그램을 잠그면 [밑줄] 탭의 텔레그램 밑줄은 "잠김" 한 줄', async ({ page }) => {
  const errors = await fixture(page, 412, { locked: true });
  await expect(page.locator(MARKS_BOX + ' [data-nh-locked]')).toHaveText('텔레그램 밑줄 2줄 · 잠김 풀기');
  // S71-19: 같은 잠김 줄 — 맨 앞 작은 텔레그램 아이콘 하나. 여기는 밑줄이 모두 텔레그램이라 위에 줄이 없으니 선도 없다(맨 위 줄은 선 없음).
  await expect(page.locator(MARKS_BOX + ' [data-nh-locked] .locked-line-ic svg')).toHaveCount(1);
  await expect(page.locator(MARKS_BOX + ' [data-nh-locked]')).toHaveCSS('border-top-style', 'none'); // 메모·밑줄 읽기가 차례로 오며 줄이 새로 그려진다 — 떨어져 나간 옛 줄(값이 빈 글자)이 아니라 지금 줄을 잰다
  await expect(page.locator('#basketView')).not.toContainText(QUOTE);
  await expect(page.locator(MARKS_BOX + ' .wait-empty')).toHaveCount(0);
  expect(errors).toEqual([]);
});
