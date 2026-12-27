import { test, expect } from '@playwright/test';
import { start, openNews } from './helpers/news-server.mjs';
import {screenFind} from './helpers/screen-find.mjs';
import { pickNowGroup } from './helpers/now-tabs.mjs';
import { openParts } from './helpers/now-detail-parts.mjs';
import { openPane, pickMedia, leftNames, rightNames } from './helpers/media-picker.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
// NEWS-클리핑 C1(docs/design/news-clipping.md) → S51-8 NEWS-전면개편 P4b: News [언론] 탭(?view=outside).
// 제목 중심 줄(색 띠·매체 이름·국제 꼬리표·시각, 요약·접기·번역은 상세로) · 위 찾기 칸 서버 찾기(S63-11) · [매체 ▾] 거르기
// · 껍데기 ⋯ [지금 채우기]·[키워드 고치기]·[언론 매체 켜고 끄기](서버 저장, 뒤로가기 한 번 = 목록) · 폰 좌우 밀기로 탭 이동.
// 서버는 흉내 낸다(시계 2026-10-06 10:00 서울, home-entry.mjs). 기사·매체·주소는 모두 가짜(example.org).
const root = page => page.locator('#newsRoot');
const items = page => root(page).locator('[data-nc-item]');
const item = (page, id) => root(page).locator(`[data-nc-item="${id}"]`);
const noWideScroll = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

for (const width of [412, 884, 1440]) {
  test(`News [언론] ${width}: 제목 중심 줄·색 띠·국제 꼬리표·읽음 굵기·지금 채우기·키워드·매체 켜고 끄기(서버 저장)`, async ({ page }) => {
    test.setTimeout(90000);
    const { errors, server } = await start(page, width);
    await openNews(page, width);
    await expect(items(page)).toHaveCount(5);
    expect(await noWideScroll(page)).toBe(true);
    // 카탈로그는 사용자 로그인으로 Edge에서. NEWS-모두에게열기 ③: 목록은 공용 기사(작업공간 칸 없음) + 내 표시만 붙여(내 작업공간), 내가 숨긴 줄은 화면에서 뺀다.
    expect(server.calls.find(c => c.what === 'edge')).toMatchObject({ action: 'catalog', method: 'POST', auth: expect.stringMatching(/^Bearer /) });
    const listQuery = server.calls.find(c => c.what === 'app_news_articles').query;
    expect(listQuery).toContain('app_news_marks(folder_id,hidden_at,keywords),app_reading_items(saved_at)'); expect(listQuery).toContain('app_news_marks.workspace_id=eq.w');
    expect(listQuery).toContain('app_reading_items.workspace_id=eq.w'); // S68-27: 보관 = 내 읽을 거리 줄(내 작업공간만)
    expect(listQuery).not.toMatch(/[?&]workspace_id=/); expect(listQuery).not.toMatch(/[,=]body(,|&|$)/);
    expect(server.calls.some(c => c.what === 'app_news_items' || c.what === 'app_feed_reads')).toBe(false);
    // 날짜 묶음(새 글 수) → 흰 상자 안 줄. 칩 줄([전체]·[별표])·이 칸의 ⋯는 없다(S51-8: 위 [매체 ▾]·껍데기 ⋯로).
    // S71-27: 맨 위 '오늘' 묶음은 머리 없이 — 그 새 글 수는 화면 첫 줄([언론] 탭도 같은 자리).
    await expect(root(page).locator('.nw-day-head')).toHaveText(['어제 · 새 글 2', '10. 4. (일) · 새 글 1']);
    await expect(root(page).locator('.nw-day-lead')).toHaveCount(1);
    await expect(page.locator('[data-sf-note="outside"]')).toHaveText('새 글 2');
    await expect(root(page).locator('[data-nc-tab], [data-nc-more], .nc-chips')).toHaveCount(0);
    await expect(root(page)).not.toContainText('사용자');
    const c1 = item(page, 'c1');
    await expect(c1.locator('.nw-title')).toHaveText('가짜 채널 기사');
    await expect(c1.locator('.nw-src')).toHaveText('가짜노동신문');
    await expect(c1.locator('.nw-time')).toHaveText('09:20');
    // 요약·본문 접기·번역·메모는 목록에 없다(상세에서). 줄은 제목 단추 하나가 덮는다(누르면 공용 상세).
    await expect(c1.locator('.nc-sum, details, [data-nc-translate], [data-nc-memo]')).toHaveCount(0);
    await expect(c1.getByRole('link', { name: /원문/ })).toHaveCount(0);
    await expect(c1.locator('[data-nc-open="c1"]')).toHaveText('가짜 채널 기사');
    await expect(c1).toHaveClass(/is-new/);
    // 외국어: 제목은 서버가 미리 번역한 한국어, 꼬리표 '국제', 매체 색은 언론 계열.
    const e1 = item(page, 'e1');
    await expect(e1.locator('.nw-title')).toHaveText('가짜 외국 기사');
    await expect(e1.locator('.nw-tag')).toHaveText('국제');
    await expect(e1).toHaveAttribute('style', /--nw-c:var\(--ds-news-press-[1-4]\)/);
    await expect(c1.locator('.nw-tag')).toHaveCount(0);
    // 대기 줄: 주소의 도메인.
    await expect(item(page, 'w1').locator('.nw-title')).toHaveText('가짜 대기 기사'); // S69: '제목 읽기 전' 없음 — 주소 경로 조각(S70-17b: 그것도 없으면 목록에서 빠진다)
    // 위 찾기 칸(S63-11): 서버 찾기 — 최근 30일 기사 + 별표 기사의 제목·한국어 제목·요약(지금 목록에 없는 기사도).
    await (await screenFind(page)).fill('유료');
    await expect(items(page)).toHaveCount(1);
    await expect(item(page, 'p1')).toBeVisible();
    const findQ = server.calls.filter(c => c.what === 'app_news_articles' && c.query.includes('ilike')).at(-1).query;
    expect(findQ).toContain('or=(title.ilike."*유료*",title_ko.ilike."*유료*",summary.ilike."*유료*")'); expect(findQ).toContain('created_at=gte.');
    // S68-27: '보관한 글' 찾기 = 내 읽을 거리 줄이 가리키는 기사(표시 표의 별표 칸이 아님).
    expect(server.calls.some(c => c.what === 'app_reading_items' && c.query.includes('news_article_id=not.is.null') && c.query.includes('app_news_articles!inner(') && c.query.includes('app_news_articles.or='))).toBe(true);
    await (await screenFind(page)).fill('없는낱말');
    await expect(root(page).locator('[data-nc-empty]')).toHaveText('최근 30일·저장한 글에서 찾은 글이 없어요');
    await (await screenFind(page)).fill('');
    await expect(items(page)).toHaveCount(5);

    // ⋯ → 지금 채우기: 언론은 fill_now → 결과 한 줄 + 목록 다시 읽기.
    server.fillArmed = true;
    await page.locator('.sf-tools [data-os-more]').click();
    await page.locator('#osMenu').getByRole('button', { name: '지금 채우기' }).click();
    await expect(root(page).locator('[data-nc-when]')).toHaveText('1건 채움');
    await expect(item(page, 'w1').locator('.nw-title')).toHaveText('채운 가짜 기사');

    // ⋯ → 키워드 고치기: 더하기·끄기·지우기(서버 저장), 뒤로가기 한 번 = 목록. 위 찾기 줄은 감춘다.
    await page.locator('.sf-tools [data-os-more]').click();
    await page.locator('#osMenu').getByRole('button', { name: '수집 설정…' }).click(); await page.locator('#osSetSheet').getByRole('button', { name: '키워드 수정', exact: true }).click(); // MU2-5: 수집 설정 줄은 [수집 설정…] 하위 창 안
    await expect(root(page).locator('[data-nc-kw]')).toHaveCount(1);
    await expect(items(page)).toHaveCount(0);
    await expect(page.locator('.sf-tools [data-nw-media]')).toBeHidden();
    await expect(root(page).locator('.nc-panel-head')).toContainText('1/30');
    await expect(root(page).locator('.nc-panel-head')).not.toContainText('하루'); // S59-1: 키워드 기사 하루 상한은 없다(밖에서 새로 찾지 않음)
    // S59-1: 키워드 줄 아래에 받은 글 가운데 그 키워드가 든 글(서버가 keywords 칸에 적어 둔 글)이 모인다.
    await expect(root(page).locator('[data-nc-kw-hits] .nw-day-head')).toHaveText(['가짜어 · 1건 · 새 글 1']);
    await expect(root(page).locator('[data-nc-kw-hits] [data-nc-kw-item="k1"] .nw-title')).toHaveText('가짜 키워드 기사');
    await root(page).locator('[data-nc-kw-input]').fill('  새 가짜어 ');
    await root(page).locator('[data-nc-kw-form] button[type="submit"]').click();
    await expect(root(page).locator('[data-nc-kw]')).toHaveCount(2);
    expect(server.calls.find(c => c.what === 'app_news_keywords' && c.method === 'POST').body).toEqual({ workspace_id: 'w', word: '새 가짜어', enabled: true });
    await root(page).locator('[data-nc-kw="가짜어"]').click();
    await expect(root(page).locator('[data-nc-kw="가짜어"]')).toHaveAttribute('aria-checked', 'false');
    expect(Object.keys(server.calls.find(c => c.what === 'app_news_keywords' && c.method === 'PATCH').body).sort()).toEqual(['enabled', 'updated_at']);
    await root(page).locator('[data-nc-kw-del="새 가짜어"]').click();
    await expect(root(page).locator('[data-nc-kw]')).toHaveCount(1);
    await page.goBack();
    await expect(items(page)).toHaveCount(5);

    // ⋯ → 언론 매체 켜고 끄기: news- 키만, 국내·해외 묶음, 켜기 = 새 줄 넣기. 켜면 [매체 ▾] 창에도 나온다.
    const callsBefore = server.calls.length;
    await page.locator('.sf-tools [data-os-more]').click();
    await page.locator('#osMenu').getByRole('button', { name: '수집 설정…' }).click(); await page.locator('#osSetSheet').getByRole('button', { name: '언론 매체 켜고 끄기', exact: true }).click(); // MU2-5: 수집 설정 줄은 [수집 설정…] 하위 창 안
    await expect(root(page).locator('.nc-group-head')).toHaveText(['국내', '해외']);
    // 이 창이 읽는 것은 news- 키뿐이다. (같은 표를 다른 칸 — 외부 소식 탭의 'news- 아님' 읽기 — 도 읽어 마지막 한 건으로 가리지 않고, 연 뒤의 읽기 중에서 찾는다.)
    await expect.poll(() => server.calls.slice(callsBefore).some(c => c.what === 'app_outside_sources' && c.method === 'GET' && c.query.includes('source_key=like.news-*'))).toBe(true);
    await expect(root(page).locator('[data-nc-source="news-fake-a"]')).toHaveAttribute('aria-checked', 'true');
    await root(page).locator('[data-nc-source="news-fake-en"]').click();
    await expect(root(page).locator('[data-nc-source="news-fake-en"]')).toHaveAttribute('aria-checked', 'true');
    expect(server.calls.find(c => c.what === 'app_outside_sources' && c.method === 'POST').body).toEqual({ workspace_id: 'w', source_key: 'news-fake-en', enabled: true });
    await root(page).locator('[data-nc-back]').click();
    await expect(items(page)).toHaveCount(5);
    // [매체 ▾] → 'Fake Wire'만: 서버에 그 news- 키만 묻는다.
    await page.locator('.sf-tools [data-nw-media]').click();
    await expect(leftNames(page)).toHaveText(['전체 글', '사회운동 전체', '언론 전체', '언론 국내', '언론 국제']);
    await expect(page.locator('#nwMediaPicker [data-lu-move-folder="t:media"] .lu-move-tag')).toHaveText('선택됨');
    await expect(rightNames(page)).toHaveText(['「언론 국내」 전체 보기', '가짜노동신문']);
    await openPane(page, 'r:foreign');
    await expect(rightNames(page)).toHaveText(['「언론 국제」 전체 보기', 'Fake Wire']);
    await pickMedia(page, 'r:foreign', 'n:news-fake-en');
    await expect(items(page)).toHaveCount(1);
    expect(server.calls.filter(c => c.what === 'app_news_articles').at(-1).query).toContain('source_key=in.(news-fake-en)');
    expect(await noWideScroll(page)).toBe(true);
    expect(errors).toEqual([]);
  });
}

// 매체 창을 열 때 시작한 읽기가 늦게 돌아와도(켜고 끈 뒤에 도착), 옛 값이 방금 켠 것을 되돌리면 안 된다(STAB-뉴스·검색).
test('News [언론] 1440: 매체 창 읽기가 늦게 와도 방금 켠 매체는 그대로 켜져 있다', async ({ page }) => {
  test.setTimeout(60000);
  const { errors, server } = await start(page, 1440);
  await openNews(page, 1440);
  await expect(items(page)).toHaveCount(5);
  let release; server.sourcesHold = new Promise(r => { release = r; });
  await page.locator('.sf-tools [data-os-more]').click();
  await page.locator('#osMenu').getByRole('button', { name: '수집 설정…' }).click(); await page.locator('#osSetSheet').getByRole('button', { name: '언론 매체 켜고 끄기', exact: true }).click(); // MU2-5: 수집 설정 줄은 [수집 설정…] 하위 창 안
  const en = root(page).locator('[data-nc-source="news-fake-en"]');
  await expect(en).toHaveAttribute('aria-checked', 'false');
  await en.click();
  await expect(en).toHaveAttribute('aria-checked', 'true');
  expect(server.calls.find(c => c.what === 'app_outside_sources' && c.method === 'POST').body).toMatchObject({ source_key: 'news-fake-en', enabled: true });
  // 켠 뒤에야 옛 읽기 답이 도착한다: 답이 화면에 닿고 두 번 그린 뒤까지 기다린다.
  const late = page.waitForResponse(r => r.request().method() === 'GET' && r.url().includes('/rest/v1/app_outside_sources'));
  release();
  await late;
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  await expect(en).toHaveAttribute('aria-checked', 'true');
  await expect(root(page).locator('[data-nc-source="news-fake-a"]')).toHaveAttribute('aria-checked', 'true');
  expect(errors).toEqual([]);
});

test('News [언론] 폰 412: 좌우로 밀어도 탭은 그대로(RSW1), ⋯ 메뉴는 하단바에 가리지 않음', async ({ page }) => {
  test.setTimeout(60000);
  const { errors } = await start(page, 412);
  await openNews(page, 412);
  await expect(items(page)).toHaveCount(5);
  const swipe = async dx => page.evaluate(async d => {
    const el = document.querySelector('#outsideRoot [data-read-bar]'), r = el.getBoundingClientRect(); // RTB2: 아래 막대(옛 [글|밑줄|메모] 탭 줄 자리)
    const x = r.left + r.width / 2, y = r.top + 12;
    const t = (cx) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t(x)], changedTouches: [t(x)] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [t(x + d)] }));
  }, dx);
  // RSW1(2026-12-10 사용자 결정, 요청 3976번): 좌우로 밀어도 탭·글 칸은 그대로(눌러서만 옮김). RTB2: 아래 막대 [읽을 거리] 그대로.
  for (const dx of [-120, 120]) {
    await swipe(dx);
    await page.waitForTimeout(150);
    await expect(page.locator('[data-read-bar] [data-read-bar-item="feed"]')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => window.KPTURouter?.current)).toBe('outside');
    await expect(page.locator('#nowPanelNews')).toBeVisible();
    await expect(page.locator('#outsideRoot')).toHaveAttribute('data-tab', 'media');
  }
  await expect(items(page)).toHaveCount(5);
  await page.locator('.sf-tools [data-os-more]').click();
  const menu = page.locator('#osMenu');
  await expect(menu).toBeVisible();
  const [m, bar] = await Promise.all([menu.boundingBox(), page.locator('.mobile-tabs').boundingBox()]);
  expect(m.y + m.height).toBeLessThanOrEqual(bar.y + 1);
  expect(errors).toEqual([]);
});

test('Now [사회운동] ⋯ [지금 채우기]: 켠 단체만 read_now로 하나씩(뉴스 클리핑 매체 키는 빼고)', async ({ page }) => {
  test.setTimeout(60000);
  const { errors, server } = await start(page, 1440);
  server.sources.set('kctu', { source_key: 'kctu', enabled: true, last_ok_at: '2026-10-05T09:07:00Z', last_error: null });
  await clickView(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 = 첫 하위 [읽을 거리](좁은 PC 칸에서는 하위 줄 [읽을 거리]가 칸 머리와 같은 곳이라 안 보임)
  await expect(page.locator('#outsideView')).toBeVisible();
  await page.locator('.sf-tools [data-os-more]').click();
  await page.locator('#osMenu').getByRole('button', { name: '지금 채우기' }).click();
  await expect.poll(() => server.calls.filter(c => c.what === 'outside-edge' && c.action === 'read_now').length).toBe(1);
  expect(server.calls.find(c => c.action === 'read_now').body).toEqual({ source: 'kctu' });
  expect(errors).toEqual([]);
});

// MU2-5 READ-수집설정(2026-12-08 사용자 결정 5번, 조사 가-5): 머리 ⋯ = [지금 채우기][수집 설정…][숨긴 글] 3줄(옛 8줄).
// [수집 설정…] = 공용 고르기 창 하나(단체 켜고 끄기·언론 매체 켜고 끄기·키워드 수정·별표 폴더·관심 주제). Esc는 창만 닫고, 창 줄은 예전 머리 ⋯ 줄과 같은 칸·같은 서버 읽기.
for (const width of [1440, 412]) test(`읽을 거리 ${width}: 머리 ⋯ 3줄 → [수집 설정…] 하위 창 → 단체 켜고 끄기 칸(같은 서버 쓰기), 뒤로가기 = 목록`, async ({ page }) => {
  test.setTimeout(60000);
  const { errors, server } = await start(page, width);
  await openNews(page, width);
  await expect(items(page)).toHaveCount(5);
  await page.locator('.sf-tools [data-os-more]').click();
  const menu = page.locator('#osMenu'), sheet = page.locator('#osSetSheet');
  await expect(menu.locator('button')).toHaveText(['지금 채우기', '수집 설정…', '숨긴 글']);
  await menu.getByRole('button', { name: '수집 설정…' }).click();
  await expect(menu).toBeHidden();
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('h2')).toHaveText('수집 설정');
  await expect(sheet.locator('[data-os-set]')).toHaveText(['단체 켜고 끄기', '언론 매체 켜고 끄기', '키워드 수정', '별표 폴더', '관심 주제']);
  if (width < 761) { const [b, bar] = await Promise.all([sheet.boundingBox(), page.locator('.mobile-tabs').boundingBox()]); expect(b.y + b.height).toBeLessThanOrEqual(bar.y + 1); }
  // Esc = 창만 닫힘(목록 그대로).
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(items(page)).toHaveCount(5);
  // 창 줄 [단체 켜고 끄기] = 예전 머리 ⋯ 줄과 같은 칸(서버 카탈로그·켠 단체 읽기).
  const before = server.calls.length;
  await page.locator('.sf-tools [data-os-more]').click();
  await menu.getByRole('button', { name: '수집 설정…' }).click();
  await sheet.getByRole('button', { name: '단체 켜고 끄기', exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(page.locator('#outsideRoot [data-os-back]')).toBeVisible();
  // 칸 안 단체 스위치를 누르면 예전처럼 서버 표(app_outside_sources)에 쓴다.
  const sw = page.locator('#outsideRoot [data-os-source]').first();
  await expect(sw).toBeVisible();
  await sw.click();
  await expect.poll(() => server.calls.slice(before).some(c => c.what === 'app_outside_sources' && ['POST', 'PATCH'].includes(c.method))).toBe(true);
  await page.goBack();
  await expect(page.locator('#outsideRoot [data-os-back]')).toHaveCount(0);
  await expect(items(page)).toHaveCount(5);
  expect(errors).toEqual([]);
});

// STAB-갈래4흔들림: PC에서 목록이 오기 전에 ⋯를 열어 두면, 목록이 온 뒤 '맨 위 글 저절로 열기'가 그 메뉴를 닫지 않는다(CI에서 [지금 채우기]를 60초 못 찾던 경쟁).
// 목록 읽기를 붙잡아 두고 ⋯를 연 뒤 풀어, 목록 줄이 그려진 다음에도 메뉴가 그대로인지 본다. 메뉴를 닫으면 그때 맨 위 글이 열린다.
test('PC News: 목록이 오기 전에 연 ⋯ 메뉴는 목록이 와도 닫히지 않음', async ({ page }) => {
  test.setTimeout(60000);
  const { errors } = await start(page, 1440);
  let release; const held = new Promise(r => { release = r; });
  await page.route(u => /\/rest\/v1\/(app_news_articles|app_outside_articles)$/.test(u.pathname), async r => { await held; return r.fallback(); });
  await clickView(page, 'outside'); // NAV-파일·읽기합침: [읽기] 칸 = 첫 하위 [읽을 거리](좁은 PC 칸에서는 하위 줄 [읽을 거리]가 칸 머리와 같은 곳이라 안 보임)
  await expect(page.locator('#outsideView')).toBeVisible();
  await page.locator('.sf-tools [data-os-more]').click();
  const fill = page.locator('#osMenu').getByRole('button', { name: '지금 채우기' });
  await expect(fill).toBeVisible();
  release();
  await expect(page.locator('#nowPanelAll .now-row').first()).toBeVisible();
  await expect(fill).toBeVisible();
  await expect(page.locator('.sf-tools [data-os-more]')).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(page.locator('#osMenu')).toBeHidden();
  await expect(page.locator('#nowPanelAll .now-row.is-open').first()).toBeVisible();
  expect(errors).toEqual([]);
});

// S48-66 NOW-뉴스상세: 아직 안 읽은 기사는 상세 전에 그 기사 하나를 먼저 읽는다(news-feed open → ai-assist now_detail 순서).
// 읽지 못하면 AI를 부르지 않고 이유·[다시]·[원래 사이트 ↗]만 보인다. 저장 원문(app_feed_bodies) 줄이 없는 옛 기사만 이 길(S51-14).
const NOW_DETAIL = { ok: true, kind: 'now_detail', detail: { level: 'full', summary: '가짜 기사 한 줄 요약입니다.', key_sentences: [{ orig: '가짜 본문 첫 문단.', ko: null }], relevance: null, implications: null, related: [], generated_at: '2026-10-06T01:00:00Z', context_at: null }, stale: false };
for (const width of [412, 1440]) {
  test(`뉴스 상세 ${width}: 제목 없는 대기 기사를 누르면 먼저 읽고 요약 상세가 뜬다`, async ({ page }) => {
    test.setTimeout(60000);
    const { errors, server } = await start(page, width);
    const order = [];
    await page.route('**/functions/v1/ai-assist', async route => { if (route.request().postDataJSON()?.kind !== 'now_detail') return route.fallback(); if (route.request().postDataJSON()?.news_item_id === 'w1') order.push('detail'); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOW_DETAIL) }); });
    page.on('request', r => { if (/news-feed\?action=open/.test(r.url()) && r.postDataJSON()?.id === 'w1') order.push('open'); });
    await openNews(page, width);
    await item(page, 'w1').locator('[data-nc-open="w1"]').click();
    // A29: 먼저 읽기(open)는 열 때 하고, 요약(now_detail)은 칩을 누른 뒤에 부른다 — 순서는 그대로 open → detail.
    await openParts(page.locator('#nowDetail .nd, [data-now-detail] .nd').first(), 'summary');
    await expect(page.locator('[data-nd-summary]')).toContainText('가짜 기사 한 줄 요약입니다.');
    expect(order.slice(0, 2)).toEqual(['open', 'detail']);
    // S69-02: 넓은 화면은 첫 글(c1 — 피드 소개만 있고 원문 줄 없음)을 저절로 열며 그 글도 한 번 읽는다. 여기서는 누른 w1의 읽기만 본다.
    expect(server.calls.find(c => c.action === 'open' && c.body?.id === 'w1')).toMatchObject({ body: { id: 'w1' } });
    await expect(page.locator('[data-nd-unread]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
  test(`뉴스 상세 ${width}: 읽지 못한 기사는 AI를 부르지 않고 이유·다시·원문`, async ({ page }) => {
    test.setTimeout(60000);
    const { errors } = await start(page, width);
    let detailCalls = 0;
    await page.route('**/functions/v1/ai-assist', async route => { if (route.request().postDataJSON()?.kind !== 'now_detail') return route.fallback(); if (route.request().postDataJSON()?.news_item_id === 'w1') detailCalls++; await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOW_DETAIL) }); });
    await page.route('**/functions/v1/news-feed?action=open', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, status: 'robots' }) }));
    await openNews(page, width);
    await item(page, 'w1').locator('[data-nc-open="w1"]').click();
    // S51-14 P4c: 요약 칸에 까닭 + [다시], 원문 칸에 까닭 한 줄 + [원래 사이트 ↗].
    const bad = page.locator('[data-nd-unread]');
    await expect(bad).toContainText('원문을 가져오면 요약해요');
    await expect(bad.getByRole('button', { name: '다시' })).toBeVisible();
    await expect(page.locator('#nowDetail [data-nd-why]')).toContainText('이 사이트가 읽기를 막아 둠');
    await expect(page.locator('#nowDetail [data-nd-why]').getByRole('link', { name: /원래 사이트/ })).toBeVisible();
    expect(detailCalls).toBe(0);
    expect(errors).toEqual([]);
  });
}

for (const width of [412, 1440]) {
  test(`뉴스 클리핑 ${width}: 목록을 열면 읽기 전 채널 기사를 서버가 바로 채운다(10분에 한 번)`, async ({ page }) => {
    test.setTimeout(60000);
    const { errors, server } = await start(page, width);
    server.fillArmed = true;
    await openNews(page, width);
    await expect(item(page, 'w1').locator('.nw-title')).toHaveText('채운 가짜 기사');
    expect(server.calls.filter(c => c.action === 'fill_now')).toHaveLength(1);
    expect(server.calls.find(c => c.action === 'fill_now').body).toEqual({});
    // 채운 뒤 목록을 다시 읽어도(읽기 전 기사가 없고 10분 안이므로) 다시 부르지 않는다.
    await pickNowGroup(page, 'all');
    await pickNowGroup(page, 'media');
    await expect(item(page, 'w1')).toBeVisible();
    expect(server.calls.filter(c => c.action === 'fill_now')).toHaveLength(1);
    expect(errors).toEqual([]);
  });
}

// NEWS-다받기 ④(11/09): 이번 달 AI 한도에 닿으면 목록 위 한 줄로 알린다(수집 때 요약·제목 번역이 조용히 멈추므로). 안 닿으면 줄 없음.
test('News [언론]: 이번 달 AI 한도에 닿으면 목록 위에 한 줄 알림, 아니면 없음', async ({ page }) => {
  const { errors, server } = await start(page, 412);
  server.aiCapped = true;
  server.items = server.items.filter(i => i.state !== 'pending'); // 읽기 전 줄이 없으면 자동 채우기 글('채울 기사 없음')이 붙지 않는다
  await openNews(page, 412);
  await expect(items(page)).toHaveCount(4);
  await expect(root(page).locator('[data-nc-when]')).toBeVisible();
  await expect(root(page).locator('[data-nc-when]')).toHaveText('이번 달 AI 한도에 닿아 요약·제목 번역이 멈춤 · 다음 달 1일 다시');
  expect(errors).toEqual([]);
});
test('News [언론]: AI 한도 안이면 알림 줄 없음', async ({ page }) => {
  const { errors, server } = await start(page, 412);
  server.items = server.items.filter(i => i.state !== 'pending');
  await openNews(page, 412);
  await expect(items(page)).toHaveCount(4);
  await expect(root(page).locator('[data-nc-when]')).toBeHidden();
  expect(errors).toEqual([]);
});
