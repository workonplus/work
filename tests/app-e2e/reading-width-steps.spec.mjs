// READ-본문폭 단계가 어느 화면 폭에서도 눈에 띄게 달라진다(PR #3519 검증 세션이 찾은 문제: 글 칸이 좁으면 [넓게]·[가득]이 안 먹음).
// 원인(사실): 본문은 '목록 | 글' 두 칸의 글 칸 안에 놓여 글 칸 폭이 진짜 상한이다. em 상한만 바꾸면 칸이 좁은 폭(700~1600)에서는 닿지도 않는다.
// 고침: [↔]이 글 칸 몫(공용 칸 나누기 값)과 본문 상한을 함께 정한다. 읽을 거리 상세와 저장한 글 둘 다 700·884·1280·1600·1920에서 좁게 < 보통 < 넓게 < 가득.
// 글·주소는 모두 예시. 서버는 흉내.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { clickSheetSub, clickView, navClick } from './helpers/shell-navigation.mjs';
// 사진은 https만·리퍼러 안 보냄·늦게 불러오기. 원문이 없는 글은 까닭 한 줄 + [원래 사이트 ↗]. 폰은 뒤로 키 = 목록, 주소에 글 id.
// 서버는 흉내 낸다(사진 주소도 가짜 — 실제로 불러오지 않게 가로챔). 글은 모두 가상.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const P1 = 'a1000000-0000-4000-8000-000000000001', P2 = 'a1000000-0000-4000-8000-000000000002', P3 = 'a1000000-0000-4000-8000-000000000003';
const post = (id, extra) => ({ id, source_key: 'kctu', kind: 'statement', lang: 'ko', title: '가상 글 ' + id.slice(-1), title_ko: null, url: 'https://nodong.org/statement/' + id.slice(-1), published_at: '2026-10-06T00:30:00Z', fetched_at: '2026-10-06T00:40:00Z', summary_ko: '가상 요약.', key_sentences: [], has_body: true, author: null, ...extra });
const POSTS = [post(P1, { author: '가상 글쓴이' }), post(P2, { published_at: '2026-10-05T00:30:00Z' }), post(P3, { published_at: '2026-10-04T00:30:00Z' })];
const BODIES = {
  [P1]: { state: 'ok', reason: null, blocks: [{ t: 'p', text: '가상 첫 문단이다 <b>태그</b>.' }, { t: 'h', text: '가상 소제목' }, { t: 'img', src: 'https://img.example.org/a.jpg', cap: '가상 사진 설명', alt: null }, { t: 'img', src: 'http://img.example.org/b.jpg', cap: null, alt: null }, { t: 'quote', text: '가상 인용.' }, { t: 'p', text: '가상 둘째 문단이다.' }] },
  [P2]: { state: 'failed', reason: 'robots', blocks: [] },
  [P3]: { state: 'lead', reason: 'paywall', blocks: [{ t: 'p', text: '가상 앞부분 문단.' }] },
};
const DETAIL = { level: 'full', summary: '가상 상세 요약.', key_sentences: [{ orig: '가상 주요 문장.', ko: null }], relevance: { topics: [], reason: '가상 연관 이유.' }, implications: { kptu: '가상 공공운수노조 시사점.', labor: '' }, related: [], generated_at: '2026-10-06T01:00:00Z', context_at: null };

async function newsServer(page) {
  // AI 답은 처음부터 붙잡아 둔다(늦은 서버 흉내, PC는 [전체]에서 맨 위 글이 먼저 저절로 열림). 시험이 release()로 푼다.
  const s = { calls: [], aiStarted: [] };
  s.aiGate = new Promise(r => { s.release = r; });
  await page.route('https://img.example.org/**', route => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>' }));
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (p === '/functions/v1/outside-feed') return ok({ ok: true, sources: [{ key: 'kctu', name: '민주노총', group: 'labor', lang: 'ko' }] });
    if (p === '/functions/v1/news-feed') { s.calls.push('news-feed' + u.search); return ok({ ok: true, sources: [], limits: {} }); }
    if (p === '/functions/v1/ai-assist') {
      const b = req.postDataJSON?.();
      if (b?.kind !== 'now_detail') return ok({ ok: true, ran: false, added: 0 });
      s.aiStarted.push(b.outside_post_id);
      if (s.aiGate) await s.aiGate;
      return ok({ ok: true, kind: 'now_detail', detail: DETAIL, stale: false });
    }
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    if (table) s.calls.push(table + decodeURIComponent(u.search));
    if (table === 'app_outside_articles') { const id = (u.searchParams.get('id') || '').replace(/^eq\./, ''); return ok(id ? POSTS.filter(x => x.id === id) : POSTS); }
    if (table === 'app_outside_article_bodies') { const id = (u.searchParams.get('article_id') || '').replace(/^eq\./, ''); return ok(BODIES[id] ? [BODIES[id]] : []); }
    if (table === 'app_outside_reads' || table === 'app_news_reads') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table === 'app_outside_sources') return ok([{ source_key: 'kctu', enabled: true, last_ok_at: '2026-10-05T09:07:00Z', last_error: null }]);
    if (table === 'app_outside_seen') return ok([{ seen_at: '2026-10-06T00:00:00Z' }]);
    if (table === 'app_now_signals') return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (table.startsWith('app_now_') || table.startsWith('app_news_') || table.startsWith('app_outside_') || table === 'app_notes') return ok([]);
    return route.fallback();
  });
  return s;
}
async function startNews(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const { prefs } = await openHome(page);
  const s = await newsServer(page);
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 → 읽을 거리
  } else await clickView(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 = 첫 하위 [읽을 거리](좁은 PC 칸에서는 하위 줄 [읽을 거리]가 칸 머리와 같은 곳이라 안 보임)
  await expect(page.locator('#outsideView')).toBeVisible();
  await pickNowGroup(page, 'movement');
  await expect(page.locator('#outsideRoot [data-os-list] [data-nw-key]')).toHaveCount(3);
  return { errors, s, prefs };
}
const root = page => page.locator('#outsideRoot');
const nd = page => root(page).locator('[data-now-detail] .nd');
const open = (page, id) => root(page).locator(`[data-os-list] [data-nw-key="outside:${id}"] .now-open`).click();
const noWideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const A = 'a6833000-0000-4000-8000-000000000001';
const QUOTE = '공공부문 인력 충원이 늦어지는 까닭';
const BODY = `첫 문단은 배경이에요.\n\n둘째 문단: ${QUOTE}을 짚어 봐요.\n\n셋째 문단은 정리예요. 아주 긴 낱말도 줄을 넘지 않아야 해요: 가나다라마바사아자차카타파하가나다라마바사아자차카타파하가나다라마바사아자차카타파하.`;

async function readingServer(page) {
  const s = {
    rows: [{ id: A, workspace_id: 'w', url: 'https://example.com/a', title: '예시 기사 하나', site: 'example.com', saved_at: '2026-11-22T01:00:00Z', read_at: null, body_state: 'ok', body_at: '2026-11-22T01:00:10Z', business_area_id: null, updated_at: '2026-11-22T01:00:10Z', body: BODY }],
    hl: [], hlPosts: [],
  };
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    const body = req.postDataJSON?.() ?? null;
    const table = p.startsWith('/rest/v1/') ? p.slice('/rest/v1/'.length) : '';
    if (table === 'app_reading_items') {
      const id = (u.searchParams.get('id') || '').replace(/^eq\./, '');
      const pick = r => { const { workspace_id, body: b, ...rest } = r; return (u.searchParams.get('select') || '').includes('body') ? { ...rest, body: b } : rest; };
      if (method === 'PATCH') { const r = s.rows.find(x => x.id === id); if (r) Object.assign(r, body); return ok(r ? [pick(r)] : []); }
      return ok((id ? s.rows.filter(x => x.id === id) : s.rows).map(pick));
    }
    if (table === 'app_news_highlights') {
      if (method === 'POST') { const row = { ...body, id: 'b6833000-0000-4000-8000-00000000000' + (s.hl.length + 1), created_at: '2026-11-22T04:00:00Z', updated_at: '2026-11-22T04:00:00Z' }; s.hlPosts.push(body); s.hl.unshift(row); return ok([row], 201); }
      return ok(s.hl);
    }
    return route.fallback();
  });
  return s;
}
async function go(page, width, name) {
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, {'저장한 글': 'reading', '읽을 거리': 'outside'}[name]); // NAV-파일·읽기합침: [읽기] 칸 → 하위 탭
  } else await navClick(page.locator('#appView>.app-nav').getByRole('link', { name, exact: true }));
}
const detail = page => page.locator('#readingView [data-rd-detail]');
const prose = page => detail(page).locator('[data-rd-prose]');
// 글 보기는 원문 다시 받기 등으로 다시 그려질 수 있다 — 읽는 사이 칸이 바뀌면(떨어진 마디는 글자 크기가 빈 값) 다시 읽는다.
const fontPx = async loc => {
  for (let i = 0; i < 40; i++) {
    const v = await loc.evaluate(el => el.isConnected ? parseFloat(getComputedStyle(el).fontSize) : NaN).catch(() => NaN);
    if (v > 0) return v;
    await loc.page().waitForTimeout(50);
  }
  return NaN;
};

async function openReading(page, width) {
  await go(page, width, '저장한 글');
  await expect(page.locator('#readingView')).toBeVisible();
  await page.locator(`#readingView .rd-row[data-rd-open="${A}"]`).click();
  await expect(prose(page).locator('p')).toHaveCount(3);
}
// S68-45: 연 글은 읽음이 되어 [안 읽음]에서 빠지므로 다시 열 때는 [전체]에서.
async function openAgain(page) {
  await page.locator('#readingView .rd-switch [data-filter-value="all"]').click();
  await page.locator(`#readingView .rd-row[data-rd-open="${A}"]`).click();
}
const WIDTHS = [700, 884, 1280, 1600, 1920];
const MIN_GAP = 40; // 이웃한 단계끼리 본문 폭이 이만큼(px)은 달라야 '눈에 띈다'
const proseW = loc => loc.evaluate(el => el.getBoundingClientRect().width);
// [↔]를 한 바퀴(보통 → 넓게 → 가득 → 좁게 → 보통) 돌며 각 단계 본문 폭을 잰다.
async function sweep(page, btn, prose) {
  const got = {};
  for (let i = 0; i < 4; i++) {
    const step = await btn.getAttribute('data-read-width-now');
    await expect.poll(() => prose.evaluate(el => el.closest('[data-read-width-target]').dataset.readWidth)).toBe(step);
    await page.waitForTimeout(120); // 칸 폭 그림이 자리잡도록 한 틱
    got[step] = await proseW(prose);
    await btn.click();
  }
  return got;
}
function expectSteps(got) {
  expect(got.narrow, JSON.stringify(got)).toBeLessThan(got.normal - MIN_GAP);
  expect(got.wide, JSON.stringify(got)).toBeGreaterThan(got.normal + MIN_GAP);
  expect(got.full, JSON.stringify(got)).toBeGreaterThan(got.wide + MIN_GAP);
}

for (const width of WIDTHS) {
  test(`읽을 거리 상세 본문 폭 단계 ${width}: 좁게 < 보통 < 넓게 < 가득`, async ({ page }) => {
    test.setTimeout(120000);
    await startNews(page, width);
    await root(page).locator('[data-os-list] [data-nw-key="outside:' + P1 + '"] .now-open').click();
    await expect(nd(page).locator('.nd-title')).toBeVisible();
    const prose = nd(page).locator('.nd-prose').first();
    const btn = nd(page).locator('[data-read-width-step]').first();
    const normal0 = await proseW(prose);
    const got = await sweep(page, btn, prose);
    expect(got.normal).toBeCloseTo(normal0, 0); // 보통 = 고치기 전 모양 그대로
    expectSteps(got);
    expect(await noWideScroll(page)).toBe(true);
  });
  test(`저장한 글 본문 폭 단계 ${width}: 좁게 < 보통 < 넓게 < 가득`, async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width, height: 900 });
    await openHome(page);
    await readingServer(page);
    await go(page, width, '저장한 글');
    await expect(page.locator('#readingView')).toBeVisible();
    await page.locator(`#readingView .rd-row[data-rd-open="${A}"]`).click();
    const prose = page.locator('#readingView [data-rd-detail] [data-rd-prose]');
    await expect(prose.locator('p')).toHaveCount(3);
    const btn = page.locator('#readingView [data-rd-detail] [data-read-width-step]');
    const got = await sweep(page, btn, prose);
    expectSteps(got);
    expect(await noWideScroll(page)).toBe(true);
  });
}
