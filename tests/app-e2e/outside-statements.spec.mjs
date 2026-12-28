import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
import { expectPickerAtButton } from './helpers/picker-anchor.mjs';
import { segBox } from './helpers/seg-box.mjs'; // UI-보기탭한모양(S52-17): 보기 탭은 보이는 알약 자리로 잰다
import {screenFind} from './helpers/screen-find.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { openPane, pickMedia, leftNames, rightNames } from './helpers/media-picker.mjs';
import { clickSheetSub, clickSettingsRow, clickView } from './helpers/shell-navigation.mjs';
import { readRows, readPicked } from './helpers/read-switch.mjs';
import { NOTE_CELLS } from './helpers/note-view.mjs';
// OUTSIDE-바깥성명 ④ 화면 1 → S51-8 NEWS-전면개편 P4b(docs/design/news-overhaul.md 6.1·6.3절, 시안 mockups/news-overhaul.html): News 목록(?view=outside).
// 탭 [전체][사회운동][언론][밑줄] + 길 '보관 ↗'(S68-24, [보관] 탭 없앰 — 읽을 거리 [News]로) — 폰 아래 떠 있는 탭 줄·폴드 오른쪽 아래·PC 위, 좌우 밀기 = 탭 이동, 고른 탭은 서버 view_prefs.news_tab.
// 위 찾기 칸(제목 바로 거르기), [매체: 전체 ▾](자료실 분류 창 부품), 줄은 날짜 묶음 → 흰 상자 안 줄(매체 색 띠·같은 색 이름·분류 꼬리표·시각·★),
// 안 읽은 글 굵게·읽은 글 흐리게(app_feed_reads, 상세를 열면 넣음). ⋯ → [단체 켜고 끄기]는 서버 표(app_outside_sources), 뒤로가기 한 번 = 목록.
// 서버는 흉내 낸다(시계 2026-10-06 10:00 서울, home-entry.mjs). 글은 모두 가상의 글.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CATALOG = [
  { key: 'kctu', name: '민주노총', group: 'labor', lang: 'ko' },
  { key: 'kptu', name: '공공운수노조', group: 'labor', lang: 'ko' },
  { key: 'laborparty', name: '노동당', group: 'party', lang: 'ko' },
  { key: 'kgreens', name: '녹색당', group: 'party', lang: 'ko' },
  { key: 'jacobin', name: 'Jacobin', group: 'foreign', lang: 'en' },
];
const POSTS = [
  { id: 'p1', source_key: 'kctu', kind: 'statement', lang: 'ko', title: '[성명] 가상 성명 하나', title_ko: null, url: 'https://nodong.org/statement/101', published_at: '2026-10-06T00:30:00Z', fetched_at: '2026-10-06T00:40:00Z', summary_ko: '가상 성명 한 문장 요약이다.', key_sentences: [], has_body: true },
  { id: 'p2', source_key: 'laborparty', kind: 'comment', lang: 'ko', title: '[논평] 가상 논평 둘', title_ko: null, url: 'https://laborparty.kr/?mod=document&page_id=13642&uid=7', published_at: '2026-10-05T03:00:00Z', fetched_at: '2026-10-05T09:07:00Z', summary_ko: '가상 논평 요약이다.', key_sentences: [], has_body: true },
  { id: 'p3', source_key: 'jacobin', kind: 'article', lang: 'en', title: 'An Imaginary Article', title_ko: '가상의 외국 글', url: 'https://jacobin.com/2026/10/imaginary', published_at: '2026-10-05T01:00:00Z', fetched_at: '2026-10-04T09:07:00Z', summary_ko: '첫 요약 문장임. 둘째 요약 문장임.', key_sentences: [{ orig: 'An imaginary key line.', ko: '가상의 핵심 문장.' }], has_body: false },
  { id: 'p4', source_key: 'kgreens', kind: 'press', lang: 'ko', title: '[보도자료] 가상 보도자료', title_ko: null, url: 'https://kgreens.org/press/?bmode=view&idx=3', published_at: '2026-10-01T05:00:00Z', fetched_at: '2026-10-01T09:07:00Z', summary_ko: '가상 보도자료 요약이다.', key_sentences: [], has_body: true },
  { id: 'p5', source_key: 'kctu', kind: 'statement', lang: 'ko', title: '[성명] 오래된 가상 성명', title_ko: null, url: 'https://nodong.org/statement/1', published_at: '2023-03-02T01:00:00Z', fetched_at: '2026-10-01T09:07:00Z', summary_ko: '오래된 성명 요약이다. 가상 공대위 공동 입장이다.', key_sentences: [], has_body: false },
];
// 언론 쪽(가짜): 국내 매체 하나·외국 매체 하나. 사회운동 글과 시각이 섞이게.
const NEWS_CATALOG = [{ key: 'news-fake-a', name: '가짜일보', region: 'domestic', lang: 'ko' }, { key: 'news-fake-en', name: 'Fake Wire', region: 'foreign', lang: 'en' }];
const NEWS = [
  { id: 'a1', lane: 'channel', url: 'https://example.org/a1', title: '가짜 언론 기사', lang: 'ko', publisher: '가짜일보', source_key: 'news-fake-a', published_at: '2026-10-06T00:50:00Z', scrapped_at: '2026-10-06T00:55:00Z', created_at: '2026-10-06T00:56:00Z', state: 'ok', summary: '가짜 요약.', body_kind: null, title_ko: null, starred_at: '2026-10-06T00:58:00Z' },
  { id: 'e1', lane: 'media', url: 'https://example.org/e1', title: 'A fake wire story', lang: 'en', publisher: 'Fake Wire', source_key: 'news-fake-en', published_at: '2026-10-05T02:00:00Z', scrapped_at: null, created_at: '2026-10-05T02:10:00Z', state: 'ok', summary: 'One line.', body_kind: null, title_ko: '가짜 외신 기사', starred_at: null },
];
const SENTENCES = { p1: [{ idx: 0, text: '가상 본문 첫 문장이다.' }, { idx: 1, text: '가상 본문 둘째 문장이다.' }] };

async function outsideServer(page, { newsCatalog = NEWS_CATALOG, news = NEWS } = {}) {
  const server = {
    sources: new Map([['kctu', true], ['laborparty', true], ['kgreens', true], ['jacobin', true]].map(([k, on]) => [k, { source_key: k, enabled: on, last_ok_at: '2026-10-05T09:07:00Z', last_error: null }])),
    // 같은 표의 뉴스 클리핑 매체 줄(news- 키): 사회운동 Now 계산에 섞이면 안 된다(흉내 서버는 조건을 무시하고 함께 돌려준다).
    newsRows: [{ source_key: 'news-fake-en', enabled: true, last_ok_at: '2026-10-06T00:30:00Z', last_error: null }, { source_key: 'news-fake-a', enabled: true, last_ok_at: '2026-10-06T00:30:00Z', last_error: null }],
    seen: [{ seen_at: '2026-10-05T00:00:00Z' }], calls: [], extra: [], reads: new Set(['p2']),
  };
  // 바로 읽기(read_now)는 열어 줄 때까지 붙잡아 둔다('읽는 중…' 확인용).
  let release;
  server.gate = new Promise(r => { release = r; });
  server.release = () => release();
  server.sources.get('kgreens').last_error = 'robots';
  server.sources.get('laborparty').last_error = 'parse_empty';
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, method = req.method();
    const ok = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (p === '/functions/v1/outside-feed') {
      const action = u.searchParams.get('action');
      server.calls.push({ what: 'edge', action, method, auth: req.headers().authorization || '', body: req.postDataJSON?.() ?? null });
      if (action === 'read_now' && method === 'POST') {
        await server.gate;
        const key = req.postDataJSON().source;
        server.extra.unshift({ id: 'n-' + key, source_key: key, kind: 'statement', lang: 'ko', title: '[성명] 바로 읽은 가상 성명', title_ko: null, url: 'https://www.kptu.net/board/detail.aspx?mid=F686C1F3&idx=1', published_at: '2026-10-06T00:50:00Z', fetched_at: '2026-10-06T01:00:00Z', summary_ko: '바로 읽은 가상 요약이다.', key_sentences: [], has_body: false });
        const row = server.sources.get(key); if (row) row.last_ok_at = '2026-10-06T01:00:00Z';
        return ok({ ok: true, source: key, status: 'ok', inserted: 1, deferred: 0 });
      }
      return action === 'catalog' && method === 'POST' ? ok({ ok: true, sources: CATALOG }) : ok({ ok: false, error: 'UNKNOWN_ACTION' }, 400);
    }
    // S51-8 News: 언론 카탈로그·기사(가짜 둘), 읽음 표(p2만 읽음 → 넣으면 기억).
    if (p === '/functions/v1/news-feed') {
      const action = u.searchParams.get('action');
      if (action === 'catalog') return ok({ ok: true, sources: newsCatalog, limits: { fill: 10, translate: 20, keywords: 30 } });
      if (action === 'fill_now') return ok({ ok: true, done: 0, status: 'nothing' });
      return ok({ ok: false }, 400);
    }
    // NEWS-모두에게열기 ③: 언론 기사는 공용 표(+ 내 표시 embed), 읽음은 사람별 표(app_news_reads·app_outside_reads, article_id).
    if (p === '/rest/v1/app_news_marks') return ok([]); // S63-11 서버 찾기의 별표 기사(없음)
    if (p === '/rest/v1/app_news_articles') {
      server.calls.push({ what: 'app_news_articles', method, query: decodeURIComponent(u.search) });
      const inKeys = /^in\.\((.*)\)$/.exec(u.searchParams.get('source_key') || '')?.[1]?.split(',');
      // S68-27: 보관(★) = 그 기사를 가리키는 내 읽을 거리 줄(app_reading_items embed). 가짜 줄의 starred_at = 그 줄의 저장 시각.
      return ok(news.filter(r => (!inKeys || inKeys.includes(r.source_key)) && likeOk(r, u.searchParams.get('or'), 'summary')).map(({ starred_at, ...r }) => ({ ...r, app_news_marks: [], app_reading_items: starred_at ? [{ saved_at: starred_at }] : [] })));
    }
    if (p === '/rest/v1/app_news_reads' || p === '/rest/v1/app_outside_reads') {
      const body = req.postDataJSON?.() ?? null;
      server.calls.push({ what: p.slice('/rest/v1/'.length), method, query: decodeURIComponent(u.search), body, prefer: req.headers().prefer || '' });
      if (method === 'POST') { server.reads.add(body.article_id); return route.fulfill({ status: 201 }); }
      const ids = /^in\.\((.*)\)$/.exec(u.searchParams.get('article_id') || '')?.[1]?.split(',') || [];
      return ok(ids.filter(id => server.reads.has(id)).map(id => ({ article_id: id })));
    }
    if (p === '/rest/v1/app_news_items') return ok([]);
    if (p === '/rest/v1/app_news_keywords' || p === '/rest/v1/app_news_folders' || p === '/rest/v1/app_notes') return ok([]);
    if (p === '/rest/v1/app_feed_reads') {
      const body = req.postDataJSON?.() ?? null;
      server.calls.push({ what: 'app_feed_reads', method, query: decodeURIComponent(u.search), body, prefer: req.headers().prefer || '' });
      if (method === 'POST') return route.fulfill({ status: 201 });
      const col = u.searchParams.has('outside_post_id') ? 'outside_post_id' : 'news_item_id';
      const ids = /^in\.\((.*)\)$/.exec(u.searchParams.get(col) || '')?.[1]?.split(',') || [];
      return ok(ids.filter(id => server.reads.has(id)).map(id => ({ [col]: id })));
    }
    // S48-27 Now: 관심 주제·환류 기록·보관 표시는 비어 있음, 관심 후보 묻기는 '아직'(서버 규칙).
    if (p.startsWith('/rest/v1/app_now_')) return method === 'POST' ? route.fulfill({ status: 201 }) : ok([]);
    if (p === '/functions/v1/ai-assist' && req.postDataJSON?.()?.kind === 'now_interests') return ok({ ok: true, kind: 'now_interests', ran: false, added: 0 });
    if (!p.startsWith('/rest/v1/app_outside_')) return route.fallback();
    const body = req.postDataJSON?.() ?? null;
    server.calls.push({ what: p.slice('/rest/v1/'.length), method, query: decodeURIComponent(u.search), body });
    if (p === '/rest/v1/app_outside_articles') {
      const inKeys = /^in\.\((.*)\)$/.exec(u.searchParams.get('source_key') || '')?.[1]?.split(',');
      const rows = [...server.extra, ...POSTS].filter(r => (!inKeys || inKeys.includes(r.source_key)) && likeOk(r, u.searchParams.get('and'), 'summary_ko'));
      const offset = Number(u.searchParams.get('offset') || 0), limit = Number(u.searchParams.get('limit') || 100);
      return ok(rows.slice(offset, offset + limit));
    }
    if (p === '/rest/v1/app_outside_article_sentences') return ok(SENTENCES[(u.searchParams.get('article_id') || '').replace(/^eq\./, '')] || []);
    if (p === '/rest/v1/app_outside_seen') {
      if (method === 'PATCH') { server.seen = [{ seen_at: body.seen_at }]; return ok(server.seen); }
      return ok(server.seen);
    }
    if (p === '/rest/v1/app_outside_sources') {
      const key = (u.searchParams.get('source_key') || '').replace(/^eq\./, '');
      if (method === 'PATCH') { const row = server.sources.get(key); if (!row) return ok([]); row.enabled = body.enabled; return ok([row]); }
      if (method === 'POST') { const row = { source_key: body.source_key, enabled: body.enabled, last_ok_at: null, last_error: null }; server.sources.set(row.source_key, row); return ok([row], 201); }
      if (u.searchParams.get('source_key') === 'like.news-*') return ok(server.newsRows);
      return ok([...server.sources.values(), ...server.newsRows]);
    }
    return ok([]);
  });
  return server;
}

// S63-11 서버 찾기 흉내: '.ilike."*낱말*…*"' 조건이 있으면 제목·한국어 제목·요약에서 낱말을 순서대로(대소문자 무시).
function likeOk(row, param, sumCol) {
  const pat = /\.ilike\."([^"]*)"/.exec(param || '')?.[1];
  if (pat === undefined) return true;
  const re = new RegExp(pat.split('*').filter(Boolean).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*'), 'i');
  return ['title', 'title_ko', sumCol].some(k => re.test(String(row[k] ?? '')));
}
async function start(page, width, initialPrefs = null, serverOpts = {}) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  if (initialPrefs) await installViewPrefsServer(page, initialPrefs);
  const home = await openHome(page);
  const server = await outsideServer(page, serverOpts);
  server.prefs = home.prefs;
  return { errors, server };
}
async function openOutside(page, width) {
  if (width <= 760) {
    await page.locator('#mobileMenuTab').click();
    await clickSheetSub(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 → 읽을 거리
  } else await clickView(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 = 첫 하위 [읽을 거리](좁은 PC 칸에서는 하위 줄 [읽을 거리]가 칸 머리와 같은 곳이라 안 보임)
  await expect(page.locator('#outsideView')).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get('view')).toBe('news');
}
const root = page => page.locator('#outsideRoot');
const rows = (page, panel) => root(page).locator(`${panel} [data-nw-key]`);
const row = (page, key) => root(page).locator(`[data-nw-key="${key}"]:visible`);
const noWideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
// 줄·탭 밖(날짜 머리)에서 손가락으로 왼쪽(dx<0)·오른쪽으로 민다.
async function swipeOn(locator, dx) {
  await locator.evaluate((el, dx) => {
    const r = el.getBoundingClientRect(), y = r.top + r.height / 2, x0 = r.left + r.width / 2;
    const t = (type, x) => { const p = new Touch({ identifier: 1, target: el, clientX: x, clientY: y }); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [p], changedTouches: [p] })); };
    t('touchstart', x0); t('touchend', x0 + dx);
  }, dx);
}

for (const width of [412, 884, 1280]) {
  test(`News 목록 ${width}: 탭 다섯 자리·[전체] 한 줄·색 띠·꼬리표·읽음 굵기·찾기·매체 선택·탭 서버 저장·단체 켜고 끄기`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors, server } = await start(page, width);
    await openOutside(page, width);
    // RTB2(2026-12-10): 화면 안 탭 줄은 없고 [읽기] 아래 막대(옛 '보관 ↗' 길도 없음). 처음은 [전체](news_tab·옛 now_tab 둘 다 없음 → 저장 안 함).
    await expect(root(page).getByRole('tab')).toHaveCount(0);
    await expect(readRows(page)).toHaveText(NOTE_CELLS); // RBP1: 폰 = 아래 막대, PC = 왼쪽 [읽기] 아래 줄
    await expect(root(page)).toHaveAttribute('data-tab', 'all');
    await expect(page.locator('#osTitle')).toHaveText('읽을 거리');
    // [전체] = 사회운동 글 + 언론 기사를 시각 최신 순으로(날짜 묶음 → 흰 상자).
    const all = rows(page, '[data-nw-all]');
    await expect(all).toHaveCount(POSTS.length + NEWS.length);
    await expect(all.first()).toHaveAttribute('data-nw-key', 'news:a1');
    // S71-27 NEWS-머리한줄: 맨 위 '오늘' 묶음은 머리 줄 없이 — 새 글 수는 화면 첫 줄(읽을 거리 · 새 글 N). 아래 날짜 묶음 머리는 그대로.
    await expect(root(page).locator('[data-nw-all] .nw-day-lead')).toHaveCount(1);
    await expect(root(page).locator('[data-nw-all] .nw-day-head').first()).toHaveText(/^어제/);
    await expect(page.locator('[data-sf-note="outside"]')).toHaveText('새 글 2');
    await expect(root(page).locator('[data-nw-all] .nw-card')).toHaveCount(4);
    // 줄: 색 띠·같은 색 매체 이름·분류 꼬리표(성명 = 성명·논평·보도자료, 국제 = 외국 글)·시각·★(별표한 기사). 요약 줄은 없다.
    const p1 = row(page, 'outside:p1');
    await expect(p1.locator('.nw-title')).toHaveText('[성명] 가상 성명 하나');
    await expect(p1.locator('.nw-src')).toHaveText('민주노총');
    await expect(p1.locator('.nw-tag')).toHaveText('성명');
    await expect(p1.locator('.nw-time')).toHaveText('09:30');
    await expect(p1).toHaveAttribute('style', '--nw-c:var(--ds-news-id-kctu);--nw-bar:var(--ds-news-id-kctu-bar)');
    const [bar, src] = await Promise.all([p1.locator('.nw-bar').evaluate(el => getComputedStyle(el).backgroundColor), p1.locator('.nw-src').evaluate(el => getComputedStyle(el).color)]);
    expect(bar).toBe(src);
    await expect(row(page, 'outside:p3').locator('.nw-tag')).toHaveText('국제');
    // 공대위 표시(L3): 매체 이름 바로 뒤 작은 꼬리표 — 민주노총·공공운수노조 글 중 제목·요약에 '공대위'가 든 글만.
    await expect(row(page, 'outside:p5').locator('.nw-meta > span:nth-child(-n+2)')).toHaveText(['민주노총', '공대위']);
    await expect(p1.locator('.nw-badge')).toHaveCount(0);
    await expect(row(page, 'news:e1').locator('.nw-tag')).toHaveText('국제');
    await expect(row(page, 'news:e1').locator('.nw-title')).toHaveText('가짜 외신 기사');
    await expect(row(page, 'news:a1').locator('.nw-tag')).toHaveCount(0);
    await expect(row(page, 'news:a1').locator('.nw-star')).toHaveCount(1);
    await expect(root(page).locator('.os-lead, .nc-sum')).toHaveCount(0);
    // 읽음: 서버 표에 있는 p2만 흐리게, 나머지는 굵게. 묶음 머리에 새 글 수.
    await expect(row(page, 'outside:p2')).toHaveClass(/is-read/);
    await expect(p1).toHaveClass(/is-new/);
    expect(await p1.locator('.nw-title').evaluate(el => getComputedStyle(el).fontWeight)).toBe('700');
    expect(server.calls.find(c => c.what === 'app_outside_reads' && c.method === 'GET').query).toContain('workspace_id=eq.w');
    expect(await noWideScroll(page)).toBe(true);

    // RTB2: 아래 막대 자리 — 폰 틀은 하단바 바로 위 가운데. RBP1: PC 틀에는 막대가 없다. 자세한 자리는 read-bottom-bar.spec.mjs·read-bar-phone-only.spec.mjs.
    if (width <= 760) {
      const tb = await segBox(page.locator('[data-read-bar]:visible')), vw = width;
      expect(Math.abs(tb.x + tb.width / 2 - vw / 2)).toBeLessThan(4);
      expect(tb.y).toBeGreaterThan(700);
    } else await expect(page.locator('[data-read-bar]')).toHaveCount(0);

    // 상세를 열면 읽음 한 줄(on_conflict + ignore-duplicates = 이미 있으면 그대로), 줄은 흐리게.
    await p1.locator('.now-open').click();
    await expect.poll(() => server.calls.filter(c => c.what === 'app_outside_reads' && c.method === 'POST').map(c => c.body)).toContainEqual({ workspace_id: 'w', article_id: 'p1' });
    const post = server.calls.find(c => c.what === 'app_outside_reads' && c.method === 'POST' && c.body.article_id === 'p1');
    expect(post.query).toBe('?on_conflict=workspace_id,article_id');
    expect(post.prefer).toContain('resolution=ignore-duplicates');
    if (width <= 760) await page.goBack();
    await expect(row(page, 'outside:p1')).toHaveClass(/is-read/);

    // 위 찾기 칸(S63-11): [전체]는 서버 찾기 — 언론 기사 + 사회운동 글, 최근 30일 + 보관한 글의 제목·한국어 제목·요약. 문장 찾기 결과 칸은 열지 않는다.
    const find = (await screenFind(page));
    await find.fill('외신');
    await expect(rows(page, '[data-nw-all]')).toHaveCount(1);
    await expect(row(page, 'news:e1')).toBeVisible();
    expect(server.calls.filter(c => c.what === 'app_outside_articles').at(-1).query).toContain('summary_ko.ilike."*외신*"');
    await find.press('Enter');
    await expect(root(page).locator('[data-os-search]')).toBeHidden();
    await find.fill('');
    await expect(rows(page, '[data-nw-all]')).toHaveCount(POSTS.length + NEWS.length);

    // [매체: 전체 ▾]: 자료실 분류 창과 같은 부품 — 전체 → 묶음 → 켠 매체. 고르면 그 매체 글만(서버에 그 키만 묻는다).
    const dd = page.locator('.sf-tools [data-nw-media]');
    await expect(dd).toHaveText('매체: 전체 글');
    await dd.click();
    const pick = page.locator('#nwMediaPicker');
    await expect(pick).toBeVisible();
    // V91-MD1 ② 두 칸(C안): 왼쪽 = 묶음 줄 셋 + 켠 매체가 있는 중분류(처음엔 첫 중분류가 열림), 오른쪽 = 연 중분류의 '전체 보기' + 매체.
    await expect(leftNames(page)).toHaveText(['전체 글', '사회운동 전체', '노동', '정당', '국제', '언론 전체', '언론 국내', '언론 국제']);
    await expect(rightNames(page)).toHaveText(['「노동」 전체 보기', '민주노총']);
    for (const [group, names] of [['g:party', ['「정당」 전체 보기', '노동당', '녹색당']], ['g:foreign', ['「국제」 전체 보기', 'Jacobin']], ['r:domestic', ['「언론 국내」 전체 보기', '가짜일보']], ['r:foreign', ['「언론 국제」 전체 보기', 'Fake Wire']]]) {
      await openPane(page, group);
      await expect(rightNames(page)).toHaveText(names);
    }
    // V93-MD5: 아래 줄에는 [매체 삭제] 하나뿐(새 폴더·폴더 밖 단추 없음).
    await expect(pick.locator('.lu-move-foot button')).toHaveText(['매체 삭제']);
    if (process.env.S62_SHOT) await page.screenshot({ path: `${process.env.S62_SHOT}/news-media-picker-${width}.png` });
    await pickMedia(page, 'g:party', 'g:party');
    await expect(dd).toHaveText('매체: 정당');
    await expect(rows(page, '[data-nw-all]')).toHaveCount(2);
    expect(server.calls.filter(c => c.what === 'app_outside_articles').at(-1).query).toContain('source_key=in.(laborparty,kgreens)');
    await dd.click();
    await pickMedia(page, 'r:foreign', 'n:news-fake-en');
    await expect(rows(page, '[data-nw-all]')).toHaveCount(1);
    expect(server.calls.filter(c => c.what === 'app_news_articles').at(-1).query).toContain('source_key=in.(news-fake-en)');
    await dd.click();
    await pick.locator('[data-lu-move-folder="t:all"]').click();
    await expect(rows(page, '[data-nw-all]')).toHaveCount(POSTS.length + NEWS.length);

    // VIEW-탭거르기통일: 탭은 [글|밑줄|메모]. RSW1(2026-12-10 사용자 결정, 요청 3976번): 줄 밖(날짜 머리)을 좌우로 밀어도 보기는 그대로(눌러서만 옮김).
    // 사회운동·언론은 ▾ [매체: …] 맨 위 묶음 줄로 고른다. 고른 글 칸은 서버 view_prefs.news_tab.
    if (width < 1200) {
      for (const dx of [-160, 160]) {
        await swipeOn(root(page).locator('[data-nw-all] .nw-day-head').first(), dx);
        await page.waitForTimeout(150);
        await expect(root(page)).toHaveAttribute('data-tab', 'all');
        await expect(readPicked(page)).toHaveText('읽을 거리'); // 폰 = 아래 막대 눌린 칸, PC = 왼쪽 [읽기] 아래 고른 줄(RBP1)
      }
    }
    await pickNowGroup(page, 'movement');
    await expect(dd).toHaveText('매체: 사회운동 전체');
    await expect(dd).toHaveClass(/is-set/);
    await expect(root(page)).toHaveAttribute('data-tab', 'movement');
    await expect.poll(() => server.prefs.value?.news_tab).toBe('movement');
    const mv = rows(page, '[data-os-list]');
    // S63-11: 국내 단체 글 먼저, 국제(Jacobin) 글은 아래 접힌 '국제' 묶음 — 펼치면 그 안 줄이 보인다(화면 메모리).
    const intl = root(page).locator('[data-os-list] details[data-os-intl]');
    await expect(mv).toHaveCount(POSTS.length - 1);
    await expect(intl.locator('summary')).toHaveText(/^국제 · 1건/);
    await expect(intl.locator('[data-nw-key="outside:p3"]')).toHaveCount(0);
    await intl.locator('summary').click();
    await expect(mv).toHaveCount(POSTS.length);
    await expect(intl.locator('[data-nw-key="outside:p3"]')).toHaveCount(1);
    expect(await root(page).locator('[data-os-list] [data-nw-key]').evaluateAll(els => els.at(-1).dataset.nwKey)).toBe('outside:p3');
    await expect(root(page).locator('[data-os-when]')).toHaveText('마지막으로 읽음 어제 18:07 · 다음 곧(08:07 예정분)');
    // [사회운동] 탭의 매체 창에는 언론이 없다.
    await dd.click();
    await expect(leftNames(page)).toHaveText(['전체 글', '사회운동 전체', '노동', '정당', '국제', '언론 전체']);
    await expect(pick.locator('[data-lu-move-folder="t:movement"] .lu-move-tag')).toHaveText('선택됨');
    for (const [group, names] of [['g:labor', ['「노동」 전체 보기', '민주노총']], ['g:party', ['「정당」 전체 보기', '노동당', '녹색당']], ['g:foreign', ['「국제」 전체 보기', 'Jacobin']]]) {
      await openPane(page, group);
      await expect(rightNames(page)).toHaveText(names);
    }
    await expect(pick.locator('[data-lu-move-pane^="r:"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
    // 글 줄 위를 밀면 탭이 아니라 줄 밀기(숨기기·보관)의 몫 — 탭은 그대로.
    if (width < 1200) { await swipeOn(row(page, 'outside:p4'), -160); await expect(root(page)).toHaveAttribute('data-tab', 'movement'); }

    // ⋯ → 단체 켜고 끄기: 카탈로그 단체마다 켬/끔 + 상태(마지막 읽은 시각·막힘). 위 줄·탭 줄은 감춘다.
    await page.locator('.sf-tools [data-os-more]').click();
    await page.locator('#osMenu').getByRole('button', { name: '수집 설정…' }).click(); await page.locator('#osSetSheet').getByRole('button', { name: '단체 켜고 끄기', exact: true }).click(); // MU2-5: 수집 설정 줄은 [수집 설정…] 하위 창 안
    const sw = key => root(page).locator(`[data-os-source="${key}"]`);
    await expect(sw('kctu')).toBeVisible();
    await expect(page.locator('.sf-tools [data-nw-media]')).toBeHidden();
    await expect(sw('kptu')).toHaveAttribute('aria-checked', 'false');
    await expect(root(page).locator('[data-os-on-count]')).toHaveText('켬 4');
    // NEWS-출처목록가나다: 묶음 순서는 그대로(노동·정당·국제), 묶음 안은 가나다(카탈로그는 민주노총 → 공공운수노조 순서).
    await expect(root(page).locator('.os-src-group-head')).toHaveText(['노동', '정당', '국제']);
    await expect(root(page).locator('.os-src-name')).toHaveText(['공공운수노조', '민주노총', '노동당', '녹색당', 'Jacobin']);
    if (process.env.S62_SHOT) await page.screenshot({ path: `${process.env.S62_SHOT}/news-sources-${width}.png` });
    await expect(root(page).locator('.os-src-note.is-bad')).toHaveText(['못 읽음 · 사이트 구조 바뀜', '못 읽음 · 사이트가 자동 읽기 막음']);
    await sw('kptu').click();
    await expect(sw('kptu')).toHaveAttribute('aria-checked', 'true');
    expect(server.calls.filter(c => c.what === 'app_outside_sources' && c.method === 'POST').at(-1).body).toEqual({ workspace_id: 'w', source_key: 'kptu', enabled: true });
    await expect.poll(() => server.calls.filter(c => c.what === 'edge' && c.action === 'read_now').length).toBe(1);
    await expect(root(page).locator('.os-src-row:has([data-os-source="kptu"]) [data-os-reading] [data-wait]')).toHaveCount(1);
    server.release();
    await expect(root(page).locator('.os-src-row:has([data-os-source="kptu"]) .os-src-note')).toHaveText('마지막 10. 6. (화) 10:00');
    // 뒤로가기 한 번 = 목록. 바로 읽은 글이 곧바로 보인다.
    await page.goBack();
    await expect(mv).toHaveCount(POSTS.length + 1);
    await expect(row(page, 'outside:n-kptu').locator('.nw-title')).toHaveText('[성명] 바로 읽은 가상 성명');
    await expect.poll(() => server.calls.some(c => c.what === 'app_outside_seen' && c.method === 'PATCH')).toBe(true);
    expect(await noWideScroll(page)).toBe(true);

    // 새로고침해도 마지막 탭은 서버에서 다시 읽는다(기기 저장 없음).
    await page.reload();
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
    await expect(page.locator('#outsideView')).toBeVisible();
    await expect(root(page)).toHaveAttribute('data-tab', 'movement');
    expect(errors).toEqual([]);
  });
}

test('News 처음 탭: news_tab이 없으면 옛 now_tab을 바꿔 한 번 옮겨 적는다(옛 값은 그대로)', async ({ page }) => {
  const { server } = await start(page, 1280, { now_tab: 'news' });
  await openOutside(page, 1280);
  await expect(root(page)).toHaveAttribute('data-tab', 'media');
  await expect.poll(() => server.prefs.value?.news_tab).toBe('media');
  expect(server.prefs.value.now_tab).toBe('news');
});

// S54-04 UI-고르기창버튼아래(11/08 사용자 결정 B): [매체: 전체 ▾] 창은 폰·폴드·PC 모두 누른 버튼 바로 아래 작은 창 — 첫 줄 '전체'가 다 보이고 아래 메뉴 줄과 겹치지 않는다.
for (const width of [390, 884, 1280]) test(`News 매체 고르기 창은 누른 버튼 바로 아래 ${width}`, async ({ page }) => {
  const { errors } = await start(page, width);
  await openOutside(page, width);
  const dd = page.locator('.sf-tools [data-nw-media]');
  await dd.click();
  const pick = page.locator('#nwMediaPicker');
  await expectPickerAtButton(page, pick, dd, { maxWidth: 560 }); // V91-MD1 두 칸 창
  await expect(pick.locator('.lu-move-item').first()).toHaveText(/^전체/);
  await expect(pick.locator('.lu-move-item').first()).toBeInViewport({ ratio: 1 });
  await pickMedia(page, 'g:party', 'g:party');
  await expect(pick).toBeHidden();
  await expect(dd).toHaveText('매체: 정당');
  expect(errors).toEqual([]);
});

// S69 NEWS-제목늘읽기·NEWS-사설칼럼(사용자 11/24): 제목 없는 줄은 '제목 읽기 전'으로 남지 않고(대기·robots 모의), [매체 ▾]에 '사설·칼럼' 묶음 하나 — 고르면 사설·칼럼만.
// S70-17b NEWS-제목꼭얻기(사용자 11/25 "못읽으면 차라리 목록에서 빠지는게 나음"): 주소 조각도 없는 줄(동아일보 꼴)은 목록에서 빠진다.
test('S69 News: 제목 없는 대기·robots 줄은 주소 조각으로, 조각도 없으면 목록에서 빠짐, [매체 ▾] 사설·칼럼 묶음으로 거르기', async ({ page }) => {
  test.setTimeout(90000);
  const newsCatalog = [...NEWS_CATALOG, { key: 'news-fake-a-opinion', name: '가짜일보 사설·칼럼', region: 'opinion', lang: 'ko' }];
  const base = { lane: 'channel', lang: 'ko', publisher: null, source_key: null, published_at: null, summary: null, body_kind: null, title_ko: null, starred_at: null, title: null };
  const news = [...NEWS,
    { ...base, id: 't1', url: 'https://www.donga.com/news/Politics/article/all/20261124/132845001/1', scrapped_at: '2026-10-06T01:58:00Z', created_at: '2026-10-06T01:58:00Z', state: 'pending' },
    { ...base, id: 't2', url: 'https://news.example.org/2026/10/06/workers-win-wage-deal', scrapped_at: '2026-10-06T01:57:00Z', created_at: '2026-10-06T01:57:00Z', state: 'robots' },
    { ...base, id: 'o1', lane: 'media', url: 'https://example.org/o1', title: '[사설] 가짜 사설 하나', publisher: '가짜일보 사설·칼럼', source_key: 'news-fake-a-opinion', published_at: '2026-10-06T01:00:00Z', created_at: '2026-10-06T01:05:00Z', state: 'ok' },
  ];
  const { errors, server } = await start(page, 412, null, { newsCatalog, news });
  server.newsRows.push({ source_key: 'news-fake-a-opinion', enabled: true, last_ok_at: '2026-10-06T00:30:00Z', last_error: null });
  await openOutside(page, 412);
  await expect(row(page, 'news:t2')).toContainText('workers win wage deal');
  await expect(row(page, 'news:t1')).toHaveCount(0);
  await expect(root(page)).not.toContainText('못 읽은 기사');
  await expect(root(page)).not.toContainText('제목 읽기 전');
  const dd = page.locator('.sf-tools [data-nw-media]');
  await dd.click();
  const pick = page.locator('#nwMediaPicker');
  await expect(leftNames(page)).toContainText(['언론 국내', '사설·칼럼', '언론 국제']);
  await openPane(page, 'r:opinion');
  await expect(rightNames(page)).toHaveText(['「사설·칼럼」 전체 보기', '가짜일보 사설·칼럼']);
  await pickMedia(page, 'r:opinion', 'r:opinion');
  await expect(dd).toHaveText('매체: 사설·칼럼');
  await expect(rows(page, '[data-nw-all]')).toHaveCount(1);
  await expect(row(page, 'news:o1')).toBeVisible();
  expect(server.calls.filter(c => c.what === 'app_news_articles').at(-1).query).toContain('source_key=in.(news-fake-a-opinion)');
  expect(errors).toEqual([]);
});

// NEWS-수집처늘리기(사용자 요청 2026-11-28: AI 코딩·축구 전술 글): [매체 ▾]에 'AI 코딩'·'축구' 묶음 — 고르면 그 묶음 글만. 폰 412·PC 1280.
for (const width of [412, 1280]) test(`읽을 거리 ${width}: [매체 ▾] AI 코딩·축구 묶음으로 거르기`, async ({ page }) => {
  test.setTimeout(90000);
  const newsCatalog = [...NEWS_CATALOG, { key: 'news-fake-tech', name: 'Fake Coding Notes', region: 'tech', lang: 'en', on: true }, { key: 'news-fake-ball', name: 'Fake Tactics Blog', region: 'football', lang: 'en', on: true }];
  const base = { lane: 'media', lang: 'en', summary: null, body_kind: null, starred_at: null, scrapped_at: null, state: 'ok' };
  const news = [...NEWS,
    { ...base, id: 'k1', url: 'https://example.org/k1', title: 'A fake note on coding agents', title_ko: '코딩 에이전트에 관한 가짜 글', publisher: 'Fake Coding Notes', source_key: 'news-fake-tech', published_at: '2026-10-06T00:40:00Z', created_at: '2026-10-06T00:45:00Z' },
    { ...base, id: 'b1', url: 'https://example.org/b1', title: 'Fake pressing shape review', title_ko: '가짜 전방 압박 분석', publisher: 'Fake Tactics Blog', source_key: 'news-fake-ball', published_at: '2026-10-06T00:20:00Z', created_at: '2026-10-06T00:25:00Z' },
  ];
  const { errors, server } = await start(page, width, null, { newsCatalog, news });
  server.newsRows.push({ source_key: 'news-fake-tech', enabled: true, last_ok_at: '2026-10-06T00:30:00Z', last_error: null }, { source_key: 'news-fake-ball', enabled: true, last_ok_at: '2026-10-06T00:30:00Z', last_error: null });
  await openOutside(page, width);
  await expect(row(page, 'news:k1')).toBeVisible();
  await expect(row(page, 'news:b1')).toBeVisible();
  const dd = page.locator('.sf-tools [data-nw-media]');
  await dd.click();
  const pick = page.locator('#nwMediaPicker');
  await expect(leftNames(page)).toContainText(['언론 국내', 'AI 코딩', '축구', '언론 국제']);
  await openPane(page, 'r:tech');
  await expect(rightNames(page)).toHaveText(['「AI 코딩」 전체 보기', 'Fake Coding Notes']);
  await openPane(page, 'r:football');
  await expect(rightNames(page)).toHaveText(['「축구」 전체 보기', 'Fake Tactics Blog']);
  await pickMedia(page, 'r:tech', 'r:tech');
  await expect(dd).toHaveText('매체: AI 코딩');
  await expect(rows(page, '[data-nw-all]')).toHaveCount(1);
  await expect(row(page, 'news:k1')).toBeVisible();
  expect(server.calls.filter(c => c.what === 'app_news_articles').at(-1).query).toContain('source_key=in.(news-fake-tech)');
  await dd.click();
  await pickMedia(page, 'r:football', 'r:football');
  await expect(dd).toHaveText('매체: 축구');
  await expect(rows(page, '[data-nw-all]')).toHaveCount(1);
  await expect(row(page, 'news:b1')).toBeVisible();
  expect(await noWideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

// READ-큐레이션(사용자 요청 2026-12-04: 취미·문화·역사 글): [매체 ▾]에 '취미·생활'·'책·문화'·'역사' 묶음 — 고르면 그 묶음 글만, 열 때 묶음 구성이 바뀌지 않는다. 폰 412·PC 1280.
for (const width of [412, 1280]) test(`읽을 거리 ${width}: [매체 ▾] 취미·생활·책·문화·역사 묶음으로 거르기`, async ({ page }) => {
  test.setTimeout(90000);
  const newsCatalog = [...NEWS_CATALOG, { key: 'news-fake-life', name: 'Fake Garden Notes', region: 'life', lang: 'en', on: true }, { key: 'news-fake-cult', name: 'Fake Review Weekly', region: 'culture', lang: 'en', on: true },
    { key: 'news-fake-hist', name: 'Fake History Journal', region: 'history', lang: 'en', on: true }];
  const base = { lane: 'media', lang: 'en', summary: null, body_kind: null, starred_at: null, scrapped_at: null, state: 'ok' };
  const mk = (id, key, publisher, title, title_ko) => ({ ...base, id, url: `https://example.org/${id}`, title, title_ko, publisher, source_key: key, published_at: '2026-10-06T00:40:00Z', created_at: '2026-10-06T00:45:00Z' });
  const news = [...NEWS, mk('l1', 'news-fake-life', 'Fake Garden Notes', 'A fake note on pruning', '가지치기에 관한 가짜 글'), mk('c1', 'news-fake-cult', 'Fake Review Weekly', 'A fake novel review', '가짜 소설 서평'),
    mk('h1', 'news-fake-hist', 'Fake History Journal', 'A fake essay on a strike', '파업에 관한 가짜 역사 글')];
  const { errors, server } = await start(page, width, null, { newsCatalog, news });
  for (const k of ['news-fake-life', 'news-fake-cult', 'news-fake-hist']) server.newsRows.push({ source_key: k, enabled: true, last_ok_at: '2026-10-06T00:30:00Z', last_error: null });
  await openOutside(page, width);
  for (const id of ['l1', 'c1', 'h1']) await expect(row(page, `news:${id}`)).toBeVisible();
  const dd = page.locator('.sf-tools [data-nw-media]');
  await dd.click();
  const pick = page.locator('#nwMediaPicker');
  await expect(leftNames(page)).toContainText(['언론 국내', '취미·생활', '책·문화', '역사', '언론 국제']);
  for (const [group, member] of [['r:life', 'Fake Garden Notes'], ['r:culture', 'Fake Review Weekly'], ['r:history', 'Fake History Journal']]) {
    await openPane(page, group);
    await expect(rightNames(page).nth(1)).toHaveText(member);
  }
  const names = async () => (await pick.locator('.lu-move-left .lu-move-item').allTextContents()).map(t => t.replace('선택됨', ''));
  const items = await names();
  await pickMedia(page, 'r:culture', 'r:culture');
  await expect(dd).toHaveText('매체: 책·문화');
  await expect(rows(page, '[data-nw-all]')).toHaveCount(1);
  await expect(row(page, 'news:c1')).toBeVisible();
  expect(server.calls.filter(c => c.what === 'app_news_articles').at(-1).query).toContain('source_key=in.(news-fake-cult)');
  await dd.click();
  expect(await names()).toEqual(items); // 열 때마다 묶음 구성이 같다('선택됨' 표시만 다름)
  await pickMedia(page, 'r:history', 'r:history');
  await expect(dd).toHaveText('매체: 역사');
  await expect(row(page, 'news:h1')).toBeVisible();
  expect(await noWideScroll(page)).toBe(true);
  expect(errors).toEqual([]);
});

// S70-17b NEWS-제목꼭얻기(사용자 11/25 10:26 "원문 못읽어도 최소한 제목이라도 읽어야함 … 못읽으면 차라리 목록에서 빠지는게 나음"): 폰 390 읽을 거리.
// 제목을 끝내 못 얻은 기사(동아일보 공유 주소 꼴 — 주소 조각도 없음)는 '못 읽은 기사 · 도메인' 카드로 보이지 않고 '새 글 N'에도 세지 않는다.
// 서버가 나중에 제목을 얻으면(같은 기사 RSS 줄 등) 다시 읽을 때 보인다. 보관한 글(공유로 넣은 글)은 [직접 넣기]를 위해 남는다.
test('S70-17b 폰 390: 제목 없는 기사는 읽을 거리 목록·새 글 수에서 빠지고, 제목이 생기면 다시 보임', async ({ page }) => {
  test.setTimeout(90000);
  const base = { lane: 'channel', lang: 'ko', publisher: null, source_key: null, published_at: null, summary: null, body_kind: null, title_ko: null, starred_at: null, title: null, state: 'failed' };
  const news = [...NEWS,
    { ...base, id: 'd1', url: 'https://www.donga.com/news/article/all/20261006/100000001/1', scrapped_at: '2026-10-06T00:58:00Z', created_at: '2026-10-06T00:58:00Z' },
    { ...base, id: 'd2', url: 'https://m.donga.com/news/Society/article/all/20261006/100000002/1', scrapped_at: '2026-10-06T00:57:00Z', created_at: '2026-10-06T00:57:00Z', state: 'pending' },
  ];
  const { errors, server } = await start(page, 390, null, { news });
  await openOutside(page, 390);
  await expect(row(page, 'news:a1')).toBeVisible();
  await expect(row(page, 'news:d1')).toHaveCount(0);
  await expect(row(page, 'news:d2')).toHaveCount(0);
  await expect(root(page)).not.toContainText('못 읽은 기사');
  // 첫 줄의 '새 글 N'(S71-27, 옛 '오늘' 묶음 머리) = 맨 위 오늘 묶음 안 굵은(안 읽은) 줄 수 — 빠진 줄은 세지 않는다.
  const today = root(page).locator('[data-nw-all] .nw-day-lead');
  const lead = page.locator('[data-sf-note="outside"]');
  await expect(today.locator('.nw-row.is-new').first()).toBeVisible();
  const fresh = await today.locator('.nw-row.is-new').count();
  await expect(lead).toHaveText(`새 글 ${fresh}`);
  await page.screenshot({ path: test.info().outputPath('no-title-hidden-390.png') });
  // 서버가 나중에 같은 기사 RSS 줄 제목을 적었다 → 다시 읽으면 보이고 새 글 수에 든다.
  Object.assign(news.find(n => n.id === 'd1'), { title: '나중에 얻은 가짜 제목', publisher: '동아일보' });
  await page.evaluate(() => window.KPTUOutside?.refresh?.());
  await expect(row(page, 'news:d1')).toContainText('나중에 얻은 가짜 제목');
  await expect(lead).toHaveText(`새 글 ${fresh + 1}`);
  await expect(row(page, 'news:d2')).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(server.calls.length).toBeGreaterThan(0);
});

// S71-27 NEWS-머리한줄(사용자 11/26 "오늘 새글 이것도 위로 밀어넣으면 될듯"): 첫 줄 = [W] 읽을 거리 · 새 글 N(작은 회색) · (빈 칸) · 찾기 · [매체 ▾] · ⋯.
// 따로 떨어진 '오늘 · 새 글 N' 줄은 없다(맨 위 '오늘' 묶음은 머리 없이). 아래 '어제'·날짜 묶음 머리는 그대로. 첫 줄은 한 줄 높이·넘침 없음.
for (const width of [344, 390, 690, 1280]) {
  test(`S71-27 읽을 거리 ${width}: 새 글 수는 첫 줄 이름 바로 뒤, 따로 된 '오늘 · 새 글' 줄 없음, 첫 줄 한 줄`, async ({ page }) => {
    test.setTimeout(60000);
    // 긴 매체 이름(가상) — 좁은 폭에서 [매체: … ▾]가 줄어드는지 보려고.
    const newsCatalog = NEWS_CATALOG.map(c => (c.key === 'news-fake-a' ? { ...c, name: '가짜일보 아주 긴 이름 매체' } : c));
    const { errors } = await start(page, width, null, { newsCatalog });
    await openOutside(page, width);
    await expect(rows(page, '[data-nw-all]')).toHaveCount(POSTS.length + NEWS.length);
    const line = page.locator(width <= 760 ? '#appView > .mobile-shell-header' : '[data-app-topline]');
    const name = width <= 760 ? line.locator('[data-mobile-view-name]') : line.locator('.topline-where [aria-current]');
    const lead = page.locator('[data-sf-note="outside"]');
    // 오늘 묶음 안 읽은 글 = p1·a1(p2만 읽음) → '새 글 2'. 첫 줄 안, 화면 이름 바로 뒤(찾기·[매체 ▾]·⋯보다 앞).
    await expect(lead).toHaveText('새 글 2');
    await expect(lead).toBeVisible();
    expect(await lead.evaluate((el, sel) => !!el.closest(sel), width <= 760 ? '.mobile-shell-header' : '[data-app-topline]')).toBe(true);
    const [nb, lb, mb, more] = await Promise.all([name.boundingBox(), lead.boundingBox(), page.locator('.sf-tools [data-nw-media]').boundingBox(), page.locator('.sf-tools [data-os-more]').boundingBox()]);
    expect(lb.x).toBeGreaterThanOrEqual(nb.x + nb.width - 1);
    expect(lb.x - (nb.x + nb.width)).toBeLessThan(16);
    expect(mb.x).toBeGreaterThan(lb.x + lb.width);
    // 한 줄: 이름·새 글·[매체 ▾]·⋯의 세로 가운데가 같은 줄, 머리 줄 높이는 한 줄(48px 이하), 오른쪽 끝이 화면 밖으로 넘지 않음.
    // S71-59 UI-화면메뉴안으로: PC 틀은 [매체 ▾]·⋯가 맨 위 줄이 아니라 화면 안 첫 줄 오른쪽 끝(RTB2: 화면 안 탭 줄은 없앴다 — 그 화면 첫 줄 자기 줄).
    const mid = b => b.y + b.height / 2;
    if (width <= 760) for (const b of [lb, mb, more]) expect(Math.abs(mid(b) - mid(nb))).toBeLessThan(6);
    else {
      expect(Math.abs(mid(lb) - mid(nb))).toBeLessThan(6);
      await expect(page.locator('[data-app-topline] :is([data-nw-media],[data-os-more])')).toHaveCount(0);
      const view = await page.locator('#outsideView').boundingBox();
      expect(Math.abs(mid(mb) - mid(more))).toBeLessThan(6);
      expect(more.x).toBeGreaterThan(mb.x + mb.width - 1);
      expect(view.x + view.width - (more.x + more.width)).toBeLessThanOrEqual(12);
    }
    expect((await line.boundingBox()).height).toBeLessThanOrEqual(48);
    expect(more.x + more.width).toBeLessThanOrEqual(width);
    expect(await lead.evaluate(el => getComputedStyle(el).fontSize)).toBe('12px');
    expect(await noWideScroll(page)).toBe(true);
    // 따로 된 '오늘 · 새 글' 줄 없음: 맨 위 묶음은 머리 없는 상자, 아래 날짜 묶음 머리는 그대로.
    await expect(root(page).locator('.nw-day-head', { hasText: /^오늘/ })).toHaveCount(0);
    await expect(root(page).locator('[data-nw-all] .nw-day').first()).toHaveClass(/nw-day-lead/);
    await expect(root(page).locator('[data-nw-all] .nw-day-head').first()).toHaveText(/^어제/);
    // [사회운동] 탭: 그 목록의 오늘 묶음(p1 하나, 안 읽음) 수로 바뀐다. [밑줄]은 날짜 묶음이 없어 비운다.
    await pickNowGroup(page, 'movement');
    await expect(lead).toHaveText('새 글 1');
    await pickNowGroup(page, 'all');
    await expect(lead).toHaveText('새 글 2');
    // 긴 매체 이름을 골라도 한 줄 그대로: 넘치지 않고 이름·새 글 수는 잘리지 않는다(좁으면 [매체 ▾] 칩이 먼저 줄어듦).
    await page.locator('.sf-tools [data-nw-media]').click();
    await pickMedia(page, 'g:labor', 'g:labor');
    await expect(page.locator('.sf-tools [data-nw-media]')).toHaveText('매체: 노동');
    await page.locator('.sf-tools [data-nw-media]').click();
    await pickMedia(page, 'r:domestic', 'n:news-fake-a');
    await expect(page.locator('.sf-tools [data-nw-media]')).toHaveText('매체: 가짜일보 아주 긴 이름 매체');
    await expect(page.locator('.sf-tools [data-nw-media]')).toHaveAttribute('aria-label', '매체: 가짜일보 아주 긴 이름 매체');
    await expect(lead).toHaveText('새 글 1');
    // 좁은 폰(344)은 앞말 '매체: '를 빼고(그래도 모자라면 이름 끝 말줄임), PC는 그대로.
    if (width <= 344) await expect(page.locator('.sf-tools [data-nw-media]')).toHaveClass(/is-tight/);
    if (width >= 1280) await expect(page.locator('.sf-tools [data-nw-media]')).not.toHaveClass(/is-tight/);
    const fit = await page.evaluate(([sel]) => {
      const box = document.querySelector(sel), name = box.querySelector('[data-mobile-view-name], .topline-where [aria-current]'), note = document.querySelector('[data-sf-note="outside"]'), more = document.querySelector('.sf-tools [data-os-more]');
      const r = more.getBoundingClientRect();
      return { right: r.right, nameCut: name.scrollWidth > name.clientWidth + 1, noteCut: note.scrollWidth > note.clientWidth + 1, h: box.getBoundingClientRect().height };
    }, [width <= 760 ? '#appView > .mobile-shell-header' : '[data-app-topline]']);
    if (process.env.S71_SHOT) await page.screenshot({ path: `${process.env.S71_SHOT}/news-head-long-${width}.png` });
    expect(fit).toMatchObject({ nameCut: false, noteCut: false });
    expect(fit.right).toBeLessThanOrEqual(width);
    expect(fit.h).toBeLessThanOrEqual(48);
    await page.locator('.sf-tools [data-nw-media]').click();
    await page.locator('#nwMediaPicker [data-lu-move-folder="t:all"]').click();
    await expect(lead).toHaveText('새 글 2');
    if (process.env.S71_SHOT) await page.screenshot({ path: `${process.env.S71_SHOT}/news-head-${width}.png` });
    // 다른 화면으로 가면 첫 줄에 남지 않는다.
    await page.evaluate(() => window.KPTURouter?.go?.('home'));
    await expect(lead).toBeHidden();
    expect(errors).toEqual([]);
  });
}

// VIEW-탭거르기통일(2026-11-28 사용자 결정, docs/design/approved/view-filter-unify.md): 탭 [글|밑줄|메모]와 ▾ [매체: …]는 같은 높이·글자·바탕,
// ▾ 맨 위 묶음 줄로 사회운동만 → 목록이 걸러지고 새로고침해도 그대로(서버 view_prefs.news_tab), 화면 색 창 아래 '버튼·탭 색'을 바꾸면
// 모든 화면 탭·▾가 함께 바뀌고 서버(view_prefs.pick_tone)에 저장, 글자 대비 4.5:1 이상(밝은·어두운 화면). 폰 412·폴드 690·PC 1280.
// 내 프로필을 여는 시험이라 '내 기록 백업' 장이 읽는 상태 답만 흉내 낸다(이 화면 시험 서버는 그 답이 없다).
const backupStub = page => page.route('https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/record-backup**', r => r.fulfill({ json: { ok: true, connected: false, last_at: null, kinds: [] } }));
const CONTRAST = `(el => { const lum = c => { const [r, g, b] = c.match(/\\d+(\\.\\d+)?/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const s = getComputedStyle(el), [a, b] = [lum(s.backgroundColor), lum(s.color)].sort((x, y) => y - x); return (a + 0.05) / (b + 0.05); })`;
for (const width of [412, 690, 1280]) test(`VIEW-탭거르기통일 ${width}: 탭·▾ 같은 높이·글자·바탕 · 묶음 거르기 서버 기억 · 바탕색 고르기 모든 화면 반영`, async ({ page }) => {
  const { errors, server } = await start(page, width);
  await backupStub(page);
  await openOutside(page, width);
  // RTB2(2026-12-10): 화면 안 [글|밑줄|메모] 탭 줄은 없앴다 — 같은 공용 ⑤ 모양인 [읽기] 아래 막대의 눌린 칸 [읽을 거리]와 ▾를 비교한다.
  // RBP1: PC 틀에는 아래 막대가 없다 — ▾만 같은 기준 높이·바탕인지 본다.
  const bar = width <= 760, tabs = page.locator('[data-read-bar]:visible'), dd = page.locator('[data-nw-media]:visible'), text = tabs.locator('[data-read-bar-item="feed"]');
  await expect(readRows(page)).toHaveText(NOTE_CELLS);
  const look = l => l.evaluate(el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return { h: Math.round(r.height), font: s.fontSize, bg: s.backgroundColor, fg: s.color }; });
  const d = await look(dd);
  expect(d.h).toBe(32); expect(d.bg).toBe('rgb(230, 228, 223)'); // 기본 차분한 회색
  if (bar) { const t = await look(text); expect(t.h).toBe(32); expect(d.font).toBe(t.font); expect(d.bg).toBe(t.bg); expect(d.fg).toBe(t.fg); }
  else await expect(page.locator('[data-read-bar]')).toHaveCount(0);
  await expect(dd).toHaveText('매체: 전체 글'); await expect(dd).not.toHaveClass(/is-set/);
  // ▾ 맨 위 묶음 줄 → 사회운동 글만. 탭은 그대로 [글].
  await pickNowGroup(page, 'movement');
  await expect(readPicked(page)).toHaveText('읽을 거리');
  await expect(dd).toHaveText('매체: 사회운동 전체'); await expect(dd).toHaveClass(/is-set/);
  await expect(root(page).locator('[data-os-list] [data-nw-key]').first()).toBeVisible();
  await expect(root(page).locator('[data-now-panel-all]')).toBeHidden();
  await expect.poll(() => server.prefs.value?.news_tab).toBe('movement');
  // 화면 열 때 한 번에 최종 모양: ▾ 상자가 처음 보이는 순간부터 글자·탭 칸 수가 바뀌지 않는다(늦게 덮어쓰기 없음).
  await page.addInitScript(() => {
    window.__vfSeen = [];
    const look = () => { const b = document.querySelector('[data-nw-media]'); if (!b || !b.getClientRects().length) return; const v = `${b.textContent}|${document.querySelectorAll('[data-read-bar] .ds-seg-btn').length}|${b.className.includes('is-set')}`; if (window.__vfSeen.at(-1) !== v) window.__vfSeen.push(v); };
    new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  });
  await page.reload();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
  await expect(root(page)).toHaveAttribute('data-tab', 'movement');
  await expect(page.locator('[data-nw-media]:visible')).toHaveText('매체: 사회운동 전체');
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.__vfSeen)).toEqual([`매체: 사회운동 전체|${width <= 760 ? NOTE_CELLS.length : 0}|true`]);
  // THEME-흙빛·탭색: 메뉴 › 화면 색 창 아래 '버튼·탭 색'(옛 내 프로필 장): 열네 칸, 기본 회색 → 남색.
  await clickSettingsRow(page, '[data-theme-open]'); // UIU3(요청 3638 ① B): 화면 색은 설정 화면 줄
  const tone = page.locator('#themeModal [data-pick-tone-host]');
  const sw = tone.locator('[data-pick-tone-choice]');
  await expect(sw).toHaveCount(14);
  await expect(sw.first()).toHaveAttribute('aria-checked', 'true');
  await tone.locator('[data-pick-tone-choice="navy"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-pick-tone', 'navy');
  await expect(tone.locator('[data-pick-tone-choice="navy"]')).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => server.prefs.value?.pick_tone).toBe('navy');
  for (const el of [tone.locator('.pt-preview .ds-pick').first(), tone.locator('.pt-preview .ds-seg-btn[aria-pressed="true"]')])
    expect(await el.evaluate(new Function(`return ${CONTRAST}`)())).toBeGreaterThanOrEqual(4.5);
  await page.locator('#themeModal [data-close="themeModal"]').click();
  await expect(page.locator('#themeModal')).toBeHidden();
  // 다른 화면(읽을 거리·일정 보기 탭)도 같은 바탕색.
  await page.evaluate(() => window.KPTURouter.go('outside'));
  if (width <= 760) await expect(text).toHaveCSS('background-color', 'rgb(59, 74, 99)');
  await expect(page.locator('[data-nw-media]:visible')).toHaveCSS('background-color', 'rgb(59, 74, 99)');
  await page.evaluate(() => window.KPTURouter.go('calendar'));
  await expect(page.locator('#calendarView .calendar-view-switch [aria-pressed="true"]')).toHaveCSS('background-color', 'rgb(59, 74, 99)');
  // 일정 화면은 뒤에서 조직 모듈(suborganizations.js, view-loader.js)을 읽고 서버에 묻는다 — 그 요청이 끝난 뒤 새로고침한다
  // (도중에 새로고침하면 끊긴 요청이 '네트워크 연결' 오류로 남아 이 시험의 오류 없음 검사가 흔들린다).
  await page.waitForFunction(() => window.__KPTU_SUBORGANIZATIONS_READY__);
  await page.evaluate(() => window.__KPTU_SUBORGANIZATIONS_READY__);
  // 새로고침해도 서버 값으로 화면 공개 전에 붙는다(기기 저장 없음).
  await page.reload();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
  await expect(page.locator('html')).toHaveAttribute('data-pick-tone', 'navy');
  // 어두운 화면에서도 대비 4.5:1 이상.
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.evaluate(() => window.KPTURouter.go('outside'));
  if (bar) expect(await text.evaluate(new Function(`return ${CONTRAST}`)())).toBeGreaterThanOrEqual(4.5);
  expect(await page.locator('[data-nw-media]:visible').evaluate(new Function(`return ${CONTRAST}`)())).toBeGreaterThanOrEqual(4.5);
  await page.emulateMedia({ colorScheme: 'light' });
  // 기본 회색으로 돌리면 서버 칸을 지우고 html 속성도 없다. 화면 바꾸기가 끝난 뒤(읽을 거리 탭이 보이고 앱이 준비된 상태) 메뉴를 연다.
  await expect(bar ? text : page.locator('[data-nw-media]:visible')).toBeVisible(); await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  const themeOpen = await clickSettingsRow(page, '[data-theme-open]'); // UIU3: 설정 화면 줄
  await expect(themeOpen).toBeVisible();
  await page.locator('#themeModal [data-pick-tone-choice="gray"]').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-pick-tone', /./);
  await expect.poll(() => server.prefs.value?.pick_tone ?? null).toBe(null);
  expect(errors).toEqual([]);
});

// 펼친 폴드(두 칸)는 목록이 오면 맨 위 글을 오른쪽에 저절로 연다. 그것이 '바깥 누름'으로 퍼져, 목록보다 먼저 연 [메뉴] 창을 닫던 고장.
for (const tab of ['all', 'media']) test(`목록이 오기 전에 연 [메뉴] 창은 맨 위 글이 저절로 열려도 닫히지 않는다 (690, ${tab === 'media' ? '언론' : '전체'})`, async ({ page }) => {
  if (tab === 'media') await installViewPrefsServer(page, { news_tab: 'media' });
  const { errors } = await start(page, 690);
  let release; const held = new Promise(r => { release = r; });
  await page.route(u => u.origin === SB && /^\/rest\/v1\/app_(outside_articles|news_articles|news_items|now_\w+)$/.test(u.pathname), async r => { await held; await r.fallback(); });
  await page.evaluate(() => window.KPTURouter.go('outside'));
  await expect(readPicked(page)).toBeVisible();
  await expect(root(page)).toHaveAttribute('data-tab', tab);
  await page.locator('#mobileMenuTab').click();
  const row = page.locator('#mobileMenu [data-settings-open]');
  await expect(row).toBeVisible();
  await expect(root(page)).not.toHaveAttribute('data-detail', 'open');
  release();
  await expect(root(page)).toHaveAttribute('data-detail', 'open'); // 맨 위 글이 저절로 열렸다
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator('#settingsView')).toBeVisible();
  expect(errors).toEqual([]);
});

test('VIEW-탭거르기통일: 서버가 아직 바탕색 칸을 모르면(DB 적용 전) 원래 색으로 되돌리고 한 줄 알림', async ({ page }) => {
  await installViewPrefsServer(page, null, { denyKeys: ['pick_tone'] });
  const { errors } = await start(page, 412);
  await backupStub(page);
  await clickSettingsRow(page, '[data-theme-open]'); // UIU3: 설정 화면 줄
  await page.locator('#themeModal [data-pick-tone-choice="forest"]').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-pick-tone', /./);
  await expect(page.locator('#themeModal [data-pick-tone-choice="gray"]')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('서버가 아직 받지 못해')).toBeVisible();
  expect(errors).toEqual([]);
});
