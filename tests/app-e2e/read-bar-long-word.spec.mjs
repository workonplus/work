// RLB2(2026-12-10 사용자 신고, RLB1 #4018 뒤에도 실기기에서 계속): 폰에서 [읽기] → 아래 막대 [밑줄]을 누르면 아래 막대와 앱 하단바가 둘 다 사라졌다.
// 원인(재현으로 확인): 실제 밑줄에는 띄어쓰기 없는 긴 글자(주소를 제목으로 저장한 글 등)가 있어 줄 끝 정보 칸이 화면 폭을 넘었다(줄바꿈 없음).
// 폰 브라우저(안드로이드 크롬·삼성 인터넷·폰 앱)는 문서가 화면보다 넓으면 '고정 자리 기준 창'(layout viewport)을 문서 폭에 맞춰 키운다 —
// 412px 화면에서 innerWidth 1648·innerHeight 3600이 되어, 화면 아래에 붙인 줄(하단바·전환 줄)이 모두 화면 밖(아래 3550px)으로 밀려 났다.
// 데스크톱 크롬·화면 폭만 바꾼 시험은 이 동작이 없어 RLB1 시험(read-bar-stays)은 통과했다. 그래서 여기는 폰 기기 흉내(isMobile)로 본다.
// 고침 두 겹: ① 앱 틀(#appView)이 폰·터치 기기에서 가로 넘침을 잘라 문서가 화면보다 넓어지지 않는다(어느 화면이든 한 곳 — topbar-actions.css)
// ② 밑줄·메모 줄의 정보 칸 글자가 긴 낱말에서도 줄을 바꾼다(news-mark-rows.css — 잘리지 않고 보인다). 글·주소·이름은 모두 예시.
import { test, expect, devices } from '@playwright/test';
import { start } from './helpers/news-server.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { clickSheetSub } from './helpers/shell-navigation.mjs';
import { noteViewOpen, MARKS_BOX, MEMOS_BOX } from './helpers/note-view.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const rid = n => `a6849100-0000-4000-8000-${String(n).padStart(12, '0')}`;
const hid = n => `b6849100-0000-4000-8000-${String(n).padStart(12, '0')}`;
const mid = n => `c6849100-0000-4000-8000-${String(n).padStart(12, '0')}`;
// 띄어쓰기 없는 긴 글자(주소를 그대로 제목으로 저장한 글처럼).
const LONG = 'https://example.com/' + 'abcdefghij'.repeat(30);

test.use({ ...devices['Pixel 7'] });

async function server(page) {
  const rows = Array.from({ length: 6 }, (_, i) => ({
    id: rid(i + 1), url: i ? `https://example.com/${i}` : LONG, title: i ? `예시 글 ${i}` : LONG, site: 'example.com',
    saved_at: '2026-11-21T01:00:00Z', read_at: null, body_state: 'ok', body: '예시 본문.', body_at: '2026-11-21T01:00:10Z', business_area_id: null, updated_at: '2026-11-21T01:00:10Z',
  }));
  const marks = Array.from({ length: 12 }, (_, i) => ({
    id: hid(i + 1), source_type: 'reading', source_id: rid((i % 6) + 1), quote: i === 3 ? LONG : `예시 밑줄 ${i + 1}`, quote_prefix: '', quote_suffix: '',
    memo: i === 5 ? LONG : null, source_title: i % 4 === 2 ? LONG : `예시 글 ${(i % 6) + 1}`, source_media: i === 7 ? LONG : 'example.com', source_date: null,
    source_url: 'https://example.com/a', mark_kind: null, mark_color: null, created_at: `2026-12-0${(i % 9) + 1}T01:00:00Z`, updated_at: `2026-12-0${(i % 9) + 1}T01:00:00Z`,
  }));
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url());
    const ok = data => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(data) });
    const one = (u.searchParams.get('id') || '').replace(/^eq\./, '');
    if (u.pathname === '/rest/v1/app_reading_items') return ok(one ? rows.filter(x => x.id === one) : rows);
    if (u.pathname === '/rest/v1/app_news_highlights' && req.method() === 'GET') return ok(marks);
    return route.fallback();
  });
  await routeMemos(page, { memos: Array.from({ length: 4 }, (_, i) => ({
    id: mid(i + 1), workspace_id: 'w', target_type: 'reading', target_id: rid(i + 1), target_title: i ? `예시 글 ${i}` : LONG,
    body: i === 1 ? LONG : `예시 메모 ${i + 1}`, quote: i === 2 ? LONG : null, kind: null, created_at: `2026-12-0${i + 1}T01:00:00Z`, updated_at: `2026-12-0${i + 1}T01:00:00Z`,
  })) });
}

const barItem = (page, item) => page.locator(`[data-read-bar] [data-read-bar-item="${item}"]`);

// 고정 자리 기준 창이 화면 폭 그대로이고(문서가 화면보다 넓지 않음), 막대·하단바가 지금 보이는 화면(visual viewport) 아래 끝에 있다.
async function barsOnScreen(page, pressed) {
  await expect(page.locator('[data-read-bar] [aria-pressed="true"]')).toHaveText([pressed]);
  await expect.poll(() => page.evaluate(() => {
    const vv = window.visualViewport, box = sel => document.querySelector(sel)?.getBoundingClientRect();
    const tabs = box('#appView > .mobile-tabs'), bar = box('[data-read-bar]');
    const inView = r => !!r && r.height > 0 && r.top >= vv.offsetTop - 0.5 && r.bottom <= vv.offsetTop + vv.height + 0.5;
    return {
      wide: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      layout: [innerWidth, innerHeight].join('x') === [Math.round(vv.width), Math.round(vv.height)].join('x'),
      tabs: inView(tabs) && tabs.bottom > vv.offsetTop + vv.height - 80,
      bar: inView(bar),
      keyboard: document.body.classList.contains('kptu-mobile-keyboard'),
    };
  }), { message: '막대·하단바가 화면 안에 있어야 한다' }).toEqual({ wide: false, layout: true, tabs: true, bar: true, keyboard: false });
}

test('폰(기기 흉내): 띄어쓰기 없는 긴 글자가 있는 밑줄·메모·저장한 글에서도 아래 막대·하단바가 화면 안에 남고, 긴 글자는 줄을 바꿔 보인다', async ({ page }) => {
  test.setTimeout(120000);
  const { errors } = await start(page, 412);
  await server(page);
  await page.locator('#mobileMenuTab').click();
  await clickSheetSub(page, 'outside');
  await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('outside');
  await barsOnScreen(page, '읽을 거리');

  for (let round = 0; round < 2; round++) {
    await noteViewOpen(page, 'highlight');
    await expect(page.locator(MARKS_BOX + ' .nh-row')).toHaveCount(12);
    await barsOnScreen(page, '밑줄·메모');
    // 긴 출처 제목·매체 이름은 잘려 숨지 않고 줄을 바꿔 줄 칸 안에 들어온다.
    // 상자가 아니라 글자 자체를 잰다(상자는 칸 안이어도 글자가 넘쳐 잘릴 수 있다).
    const spill = await page.evaluate(sel => {
      const edge = document.querySelector(sel).getBoundingClientRect().right + 0.5, out = [];
      const walk = document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const r = document.createRange(); r.selectNodeContents(n);
        if ([...r.getClientRects()].some(b => b.right > edge)) out.push(n.textContent.slice(0, 30));
      }
      return out;
    }, MARKS_BOX);
    expect(spill).toEqual([]);

    await noteViewOpen(page, 'comment');
    await expect(page.locator(MEMOS_BOX + ' .nh-row')).toHaveCount(4);
    await barsOnScreen(page, '밑줄·메모');

    await barItem(page, 'saved').tap();
    await expect(page.locator('#readingView .rd-row')).toHaveCount(6);
    await barsOnScreen(page, '저장한 글');

    await barItem(page, 'feed').tap(); // P10: 막대로 들어오면 추천
    await expect.poll(() => page.evaluate(() => window.KPTURouter?.current)).toBe('recs');
    await barsOnScreen(page, '읽을 거리');
  }
  expect(errors).toEqual([]);
});
