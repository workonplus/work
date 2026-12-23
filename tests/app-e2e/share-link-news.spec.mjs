import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';

// SHARE-기사로잇기(요청 4992): 폰 공유 '저장한 글'로 넣은 줄도 옛 '저장' 칸처럼 읽을 거리 기사에 이어진다 — 그 글에서 요약·시사점·번역을 쓸 수 있게.
// 서버(news-feed save_url)에 줄 id를 함께 한 번만 보내고, 원문은 그 기사 본문을 사본으로 쓴다(note-import를 또 부르지 않음). AI는 부르지 않는다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const ID = 'ShareLinkId_0123456789abcd', ROW = 'a4992000-0000-4000-8000-000000000001', ART = 'c4992000-0000-4000-8000-000000000001';
test.use({userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.62', viewport: {width: 412, height: 915}, hasTouch: true});

async function open(page, {link = {status: 200, json: {ok: true, status: 'saved', id: ART, linked: true}}, features, have = false} = {}) {
  const s = {saves: [], imports: [], ai: [], rows: have ? [{url: 'https://news.example.org/a/9', body_state: 'ok', body: '받아 둔 본문'}] : [], errors: []};
  const full = r => ({id: ROW, workspace_id: 'w', title: '합성 기사', site: 'news.example.org', saved_at: '2026-10-06T01:00:00Z', read_at: null, body_state: 'pending', body_at: null, business_area_id: null,
    updated_at: '2026-10-06T01:00:00Z', origin: 'direct', news_article_id: null, outside_article_id: null, folder_id: null, body: null, ...r});
  s.rows = s.rows.map(full);
  page.on('pageerror', e => s.errors.push(e.message));
  await page.addInitScript(list => {
    const fns = []; let left = list;
    window.KPTUAppShell = {
      postMessage(m) { if (String(m).startsWith('share:get:') && left) { const data = 'share:list:' + JSON.stringify(left); left = null; setTimeout(() => fns.forEach(f => f({data})), 0); } },
      addEventListener(t, f) { if (t === 'message') fns.push(f); }, removeEventListener() {},
    };
  }, {id: ID, subject: '합성 기사', text: 'https://news.example.org/a/9', target: 'reading', items: []});
  await openHome(page, {...(features ? {features} : {}), beforeLoad: async () => {
    const json = (route, data, status = 200) => route.fulfill({status, json: data});
    await page.route(SB + '/functions/v1/ai-assist**', route => { s.ai.push(route.request().postDataJSON()?.kind); return route.fallback(); });
    await page.route(SB + '/functions/v1/news-feed**', route => {
      if (new URL(route.request().url()).searchParams.get('action') !== 'save_url') return json(route, {ok: true, sources: [], limits: {}, ai: {month_capped: false}});
      s.saves.push(route.request().postDataJSON());
      if (link.status === 200) s.rows[0].news_article_id = ART;
      return json(route, link.json, link.status);
    });
    await page.route(SB + '/functions/v1/note-import**', route => { s.imports.push(route.request().postDataJSON().url); return json(route, {ok: true, state: 'ok', reason: null, title: null, site: null, blocks: [{t: 'p', text: '따로 받은 본문'}], chars: 7, truncated: false}); });
    await page.route(SB + '/rest/v1/app_news_article_bodies**', route => json(route, [{article_id: ART, state: 'ok', reason: null, rule: 'open@1', blocks: [{t: 'p', text: '기사로 읽은 본문'}]}]));
    await page.route(SB + '/rest/v1/app_reading_items**', route => {
      const req = route.request(), u = new URL(req.url()), eq = k => u.searchParams.get(k)?.replace(/^eq\./, '');
      if (req.method() === 'POST') {
        const b = req.postDataJSON();
        if (s.rows.some(r => r.url === b.url)) return json(route, {code: '23505', message: 'duplicate key'}, 409);
        s.rows.unshift(full(b)); return json(route, [s.rows[0]], 201);
      }
      if (req.method() === 'PATCH') { const r = s.rows.find(x => x.id === eq('id')); if (r) Object.assign(r, req.postDataJSON()); return json(route, r ? [r] : []); }
      return json(route, s.rows.filter(r => (!eq('id') || r.id === eq('id')) && (!eq('url') || r.url === eq('url'))));
    });
  }});
  return s;
}
const notice = page => page.locator('#kptuNotice:not([hidden])');

test('공유한 글: 줄 id와 함께 한 번 잇고 그 기사 본문을 사본으로, [열기]는 요약이 있는 읽을 거리 글 보기', async ({page}) => {
  const s = await open(page);
  await expect(notice(page)).toContainText('저장한 글에 넣었어요');
  await expect.poll(() => s.rows[0]?.body).toBe('기사로 읽은 본문');
  expect(s.saves).toEqual([{url: 'https://news.example.org/a/9', reading: ROW, title: '합성 기사'}]);
  expect(s.imports).toEqual([]);
  expect(s.ai).not.toContain('now_detail');
  expect(s.rows).toHaveLength(1);
  await notice(page).getByRole('button', {name: '열기'}).click();
  await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('outside');
  expect(s.errors).toEqual([]);
});
for (const [name, link] of [['하루 한도', {status: 429, json: {ok: false, error: 'DAILY_LIMIT'}}], ['서버 함수가 아직 없음', {status: 503, json: {ok: false, error: 'STORE_UNAVAILABLE'}}], ['옛 서버', {status: 400, json: {ok: false, error: 'INVALID_BODY'}}]])
  test(`못 이으면(${name}) 저장은 그대로, 원문은 지금 길로`, async ({page}) => {
    const s = await open(page, {link});
    await expect.poll(() => s.rows[0]?.body).toBe('따로 받은 본문');
    expect(s.saves).toHaveLength(1);
    expect(s.rows[0].news_article_id).toBe(null);
    await expect(notice(page)).toContainText('저장한 글에 넣었어요');
    expect(s.errors).toEqual([]);
  });
test('읽을 거리를 쓰지 않는 사람은 잇기를 부르지 않는다', async ({page}) => {
  const s = await open(page, {features: ['files']});
  await expect.poll(() => s.rows[0]?.body).toBe('따로 받은 본문');
  expect(s.saves).toEqual([]);
});
test('전부터 저장한 글이 아직 안 이어졌으면 잇기만 하고 원문은 다시 받지 않는다', async ({page}) => {
  const s = await open(page, {have: true});
  await expect(notice(page)).toContainText('이미 저장한 글에 있어요');
  await expect.poll(() => s.rows[0].news_article_id).toBe(ART);
  expect(s.imports).toEqual([]);
  expect(s.rows[0].body).toBe('받아 둔 본문');
});
