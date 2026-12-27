import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { noticeText } from './helpers/small-notice.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { clickSheetSub, clickView } from './helpers/shell-navigation.mjs';
import { expectDocIconRule } from './helpers/doc-icon-box.mjs';
// S52-39 NEWS-원문복사선택(시안 docs/design/mockups/news-copy-select.html, 사용자 11/08 01:39 'ㅇ'):
// 원문 칸 머리 줄 [복사][번역(외국어 글만)][−][+] ⋯. [복사] = 제목 / 매체·날짜 / 본문 전체(문단 그대로) / 원래 주소를 한 번에(번역해서 보는 중이면 한국어 본문),
// 위쪽 작은 알림 '복사했어요'. ⋯ = [모두 선택](원문 본문 전체가 선택된 상태)·[복사]·[공유](제목·주소만 — 폰 공유 창, PC·공유 창 없는 화면은 복사, S71-69).
// PC는 원문 위 우클릭도 같은 ⋯ 메뉴. 복사·선택은 화면 안에서만(서버에 새로 보내는 요청 없음). 서버는 흉내, 글은 모두 가상.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const EN = 'a2000000-0000-4000-8000-000000000001', KO = 'a2000000-0000-4000-8000-000000000002';
const post = (id, extra) => ({ id, source_key: 'kctu', kind: 'statement', lang: 'ko', title: '가상 글 ' + id.slice(-1), title_ko: null, url: 'https://nodong.org/statement/' + id.slice(-1), published_at: '2026-10-06T00:30:00Z', fetched_at: '2026-10-06T00:40:00Z', summary_ko: '가상 요약.', key_sentences: [], has_body: true, author: null, body_ko: null, ...extra });
const BLOCKS = [{ t: 'p', text: 'First fake paragraph.' }, { t: 'img', src: 'https://img.example.org/o.jpg', cap: 'Fake caption', alt: null }, { t: 'h', text: 'Fake heading' }, { t: 'quote', text: 'Fake quote.' }, { t: 'p', text: 'Second fake paragraph.' }];
const KO_TEXT = '가짜 첫 문단.\n가짜 소제목\n가짜 인용.\n가짜 둘째 문단.';
const DETAIL = { level: 'full', summary: '가상 상세 요약.', key_sentences: [], relevance: null, implications: { kptu: '가상 시사점.', labor: '' }, related: [], generated_at: '2026-10-06T01:00:00Z', context_at: null };
const SOURCES = [{ key: 'kctu', name: '민주노총', group: 'labor', lang: 'ko' }, { key: 'jacobin', name: 'Jacobin', group: 'foreign', lang: 'en' }];

async function server(page) {
  const s = { calls: [], translate: [] };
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
    if (table === 'app_outside_articles') { const id = (u.searchParams.get('id') || '').replace(/^eq\./, ''); return ok(id ? POSTS.filter(x => x.id === id) : POSTS); }
    if (table === 'app_outside_article_bodies') { const id = (u.searchParams.get('article_id') || '').replace(/^eq\./, ''); return ok(id === EN || id === KO ? [{ state: 'ok', reason: null, blocks: id === EN ? BLOCKS : [{ t: 'p', text: '가상 한글 문단.' }] }] : []); }
    if (table === 'app_outside_reads' || table === 'app_news_reads') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table === 'app_outside_sources') return ok(SOURCES.map(x => ({ source_key: x.key, enabled: true, last_ok_at: '2026-10-05T09:07:00Z', last_error: null })));
    if (table === 'app_outside_seen') return ok([{ seen_at: '2026-10-06T00:00:00Z' }]);
    if (table === 'app_now_signals') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table.startsWith('app_now_') || table.startsWith('app_news_') || table.startsWith('app_outside_') || table === 'app_notes') return ok([]);
    return route.fallback();
  });
  return s;
}
async function start(page, width) {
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

const copied = page => page.evaluate(() => window.__copied.at(-1) ?? null);
const menuBox = page => page.locator('#ndObMenu');

for (const width of [412, 884, 1440]) {
  test(`원문 [복사]·⋯ [모두 선택]·[공유] ${width}`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors, s } = await start(page, width);
    await open(page, EN);
    const d = nd(page);
    await expect(d.locator('.nd-title')).toHaveText('가상 파업 물결');
    const prose = d.locator('[data-nd-prose]');
    await expect(prose.locator('p').first()).toHaveText('First fake paragraph.');
    const head = d.locator('[data-nd-body] .nd-ob');
    const copy = head.locator('[data-nd-copy]'), more = head.locator('[data-nd-ob-more]');
    // V88-RD1: 막대 단추는 전부 같은 아이콘 단추(.ds-doc-icon) — 복사는 글자 없는 아이콘, 이름은 '복사'.
    await expect(copy).toHaveAttribute('aria-label', '복사');
    await expect(copy).toHaveText('');
    await expect(copy).toHaveClass(/ds-doc-icon/);
    await expect(more).toHaveClass(/ds-doc-icon/);
    // V88-RD1: [복사][번역][−][+][⋯] 다섯 단추가 모두 같은 규격(32px·선 없음·같은 간격).
    expect((await expectDocIconRule(page, head.locator('.nd-ob-r'), { minCount: 5 })).map(b => b.name)).toEqual(['복사', '한국어로 번역', '글자 작게', '글자 크게', ...(width < 600 ? [] : ['본문 폭: 보통 (누르면 넓게)']), '원문 메뉴']); // READ-본문폭: [−][+] 곁 [↔]
    // 머리 줄은 한 줄(폰에서도 [복사][번역][−][+] ⋯가 같은 높이), 가로 넘침 없음.
    const ys = await head.locator('.nd-ob-r > *:not([hidden])').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); }));
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(4);
    const hb = await head.boundingBox(), mb = await more.boundingBox();
    expect(mb.x + mb.width).toBeLessThanOrEqual(hb.x + hb.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    // 글을 열 때의 예전 메모 노트 찾기(feed-shared.js readMemoNote: 이 글 것 → 없으면 메모 노트 목록)가 끝난 뒤부터 센다
    // (늦게 오면 [복사]가 부른 요청처럼 섞여 아래 '추가 요청 없음' 검사가 흔들린다).
    // 넓은 화면은 맨 위 글을 스스로 먼저 연다 — 그 글의 찾기만 보고 넘어가지 않게, 연 글마다 '이 글 것' → '목록'이 짝으로 다 나갔는지 본다.
    await expect.poll(() => {
      const memo = s.calls.filter(c => c.startsWith('app_notes?') && c.includes('metadata->>outside_post_id=')), list = memo.filter(c => c.includes('=not.is.null'));
      return memo.some(c => c.includes(`=eq.${EN}`)) && list.length === memo.length - list.length;
    }).toBe(true);
    // [복사]: 제목 / 매체 · 날짜 / 문단 그대로(사진·캡션 빼고) / 원래 주소.
    const before = s.calls.length;
    await copy.click();
    expect(await noticeText(page)).toContain('복사했어요');
    const text = await copied(page);
    expect(text).toMatch(/^가상 파업 물결\nJacobin · \S/);
    expect(text).toContain('\n\nFirst fake paragraph.\n\nFake heading\n\nFake quote.\n\nSecond fake paragraph.\n\nhttps://jacobin.com/2026/10/fake');
    expect(text).not.toContain('Fake caption');
    expect(text.endsWith('https://jacobin.com/2026/10/fake')).toBe(true);
    // 번역해서 보는 중이면 한국어 본문.
    await d.locator('[data-nd-translate]').click();
    s.trRelease();
    await expect(d.locator('[data-nd-translated] p').first()).toHaveText('가짜 첫 문단.');
    await d.locator('[data-nd-copy]').click();
    await expect.poll(() => copied(page)).toContain('가짜 첫 문단.\n\n가짜 소제목\n\n가짜 인용.\n\n가짜 둘째 문단.');
    expect(await copied(page)).not.toContain('First fake paragraph.');
    await d.locator('[data-nd-translate]').click();
    await expect(d.locator('[data-nd-translated]')).toHaveCount(0);
    const extra = s.calls.slice(before).filter(c => !c.startsWith('app_outside_articles?') || !c.includes('select=body_ko'));
    expect(extra.filter(c => !/^(app_now_signals|app_feed_reads|app_news_highlights|app_outside_now_signals|app_outside_reads|app_outside_article_marks|app_outside_marks|rpc\/app_outside_article_of)/.test(c))).toEqual([]);

    // ⋯ 작은 메뉴: [모두 선택][복사][저장](S73-138)[공유][원문 다시 가져오기](S69-02 — 다 읽은 글도 메뉴에)[수정](S71-68 ② — 사회운동 글에도)[매체 삭제](V93-MD6 — 켠 매체 글만, 맨 끝) 차례.
    // 매체 없는 글·꺼진 매체 글에 [매체 삭제]가 없는 것은 news-detail-media-remove.spec.mjs가 지킨다.
    await d.locator('[data-nd-ob-more]').click();
    await expect(menuBox(page)).toBeVisible();
    await expect(menuBox(page).locator('button')).toHaveText(['모두 선택', '복사', '저장', '공유', '원문 다시 가져오기', '수정', '매체 삭제']);
    await expect(menuBox(page).locator('button').first()).toHaveClass(/row-act/);
    await menuBox(page).getByRole('button', { name: '모두 선택' }).click();
    await expect(menuBox(page)).toBeHidden();
    const sel = await page.evaluate(() => String(window.getSelection()));
    expect(sel).toContain('First fake paragraph.');
    expect(sel).toContain('Second fake paragraph.');
    expect(sel).not.toContain('원문 전체');
    expect(sel).not.toContain('가상 상세 요약.');
    // ⋯ [공유](S71-69 SHARE-글공유): 제목·주소만. 폰(좁은 화면) = 기기 공유 창, PC(761px~) = 복사 + '복사했어요'.
    await d.locator('[data-nd-ob-more]').click();
    await menuBox(page).getByRole('button', { name: '공유' }).click();
    if (width <= 760) {
      await expect.poll(() => page.evaluate(() => window.__shared.length)).toBe(1);
      expect(await page.evaluate(() => window.__shared[0])).toEqual({ title: '가상 파업 물결', text: '가상 파업 물결', url: 'https://jacobin.com/2026/10/fake' });
    } else {
      await expect.poll(() => copied(page)).toBe('가상 파업 물결\nhttps://jacobin.com/2026/10/fake');
      expect(await page.evaluate(() => window.__shared.length)).toBe(0);
    }
    // ⋯ [복사]도 같은 글.
    await d.locator('[data-nd-ob-more]').click();
    await menuBox(page).getByRole('button', { name: '복사' }).click();
    await expect.poll(() => copied(page)).toMatch(/First fake paragraph\.[\s\S]*https:\/\/jacobin\.com\/2026\/10\/fake$/);
    // 공유 창이 없는 화면(폰 앱 WebView 등)도 [공유]가 있다 — 복사로 보낸다.
    await page.evaluate(() => { navigator.share = undefined; });
    await d.locator('[data-nd-ob-more]').click();
    await expect(menuBox(page).locator('button')).toHaveText(['모두 선택', '복사', '저장', '공유', '원문 다시 가져오기', '수정', '매체 삭제']);
    await menuBox(page).getByRole('button', { name: '공유' }).click();
    await expect.poll(() => copied(page)).toBe('가상 파업 물결\nhttps://jacobin.com/2026/10/fake');
    await d.locator('[data-nd-ob-more]').click();
    await page.keyboard.press('Escape');
    await expect(menuBox(page)).toBeHidden();

    // PC(761px~): 원문 위 우클릭 = 같은 ⋯ 메뉴.
    if (width > 760) {
      await page.evaluate(() => window.getSelection().removeAllRanges());
      const pb = await prose.locator('p').first().boundingBox();
      await prose.locator('p').first().click({ button: 'right', position: { x: 10, y: pb.height / 2 } });
      await expect(menuBox(page)).toBeVisible();
      // 누른 자리 바로 옆(⋯ 밑이 아니라).
      const mb2 = await menuBox(page).boundingBox();
      expect(Math.abs(mb2.x - (pb.x + 10))).toBeLessThan(16);
      await expect(menuBox(page).locator('button').first()).toHaveText('모두 선택');
      await page.keyboard.press('Escape');
    }

    // 한글 글: [복사][−][+] ⋯ (번역 없음).
    if (width <= 760) await page.goBack();
    await open(page, KO);
    await expect(nd(page).locator('[data-nd-prose] p').first()).toHaveText('가상 한글 문단.');
    const kids = await nd(page).locator('[data-nd-body] .nd-ob-r').evaluate(el => [...el.children].map(c => c.matches('[data-nd-copy]') ? 'copy' : c.matches('[data-nd-translate]') ? 'tr' : c.matches('[data-text-size-ctl]') ? 'size' : c.matches('.rdw') ? 'width' : c.matches('[data-nd-ob-more]') ? 'more' : c.tagName.toLowerCase()));
    expect(kids).toEqual(['copy', 'size', 'width', 'more']); // READ-본문폭: [−][+] 곁 [↔]
    await nd(page).locator('[data-nd-copy]').click();
    await expect.poll(() => copied(page)).toMatch(/^가상 글 2\n민주노총 · [\s\S]*\n\n가상 한글 문단\.\n\nhttps:\/\/nodong\.org\/statement\/2$/);
    expect(errors).toEqual([]);
  });
}
