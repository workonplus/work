// 옷장 스타일 글 모으기(설계 docs/design/wardrobe-style.md 3절): 옷차림 글 거르기 규칙(_shared/style-read.ts)과 매체 표시(style·only·brief). 제목은 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {isStyleRead} from '../supabase/functions/_shared/style-read.ts';
const C = await import('../supabase/functions/_shared/news-catalog.ts');
const R = await import('../supabase/functions/_shared/news-rank.ts');
const H = await import('../supabase/functions/news-feed/handler.ts');
const read = (title, summary = '', category = '') => isStyleRead({title, summary, category});
const ADDED = ['news-esquire-kr', 'news-the-edit', 'news-arena-kr', 'news-bazaar-kr', 'news-elle-kr'];

test('입는 법·옷 이야기 글은 받는다(한국어·영어)', () => {
  for (const t of ['회색 니트, 이렇게 입으면 다르다', '겨울 니트 스타일링 다섯 가지', '코트 안에 겹쳐 입기 좋은 것', '플리스 재킷 입는 법', '가디건 코디, 단추는 몇 개까지', '바지 밑단, 신발마다 다른 길이', '올겨울 코트 트렌드', '니트 보풀 덜 생기게 관리하기', '셔츠와 어울리는 바지 색',
    'How to wear a grey cardigan', 'What our editor is wearing this winter', 'Three ways to wear corduroy trousers', 'A guide to coat length', 'Layering under a tweed jacket']) assert.equal(read(t), true, t);
  assert.equal(read('올겨울의 니트', '셔츠 위에 겹쳐 입는 순서를 정리했다'), true, '제목에 옷, 소개에 입는 법');
});

test('할인·상품 소식·화장품·다른 이야기는 옷 이름이 있어도 받지 않는다', () => {
  for (const t of ['니트 스타일링, 지금 30% 할인', '코트 코디 쿠폰 증정', '새 운동화 출시, 코디까지', '연말 선물로 좋은 머플러 스타일링', '겨울 코트 특가 모음', '브랜드 협업 재킷 발매', '헤어 스타일링 순서', '가을 메이크업 트렌드', '연말 다이닝 네 곳', '시계 고르는 법', '배우 인터뷰: 새 영화', '',
    'Black Friday deals: how to wear it', 'Best belt brands', 'Holiday gift guide for sweater lovers', 'New jacket drops this week', '20% off knitwear and styling tips', 'Hair styling basics']) assert.equal(read(t), false, t);
  assert.equal(read('니트 입는 법', '이 글에는 유료 광고가 포함되어 있습니다'), false);
  assert.equal(read('겨울 스타일링', '', '뷰티'), false);
  for (const v of [null, 1, {}, undefined]) assert.equal(isStyleRead({title: v}), false);
});

test('카탈로그: 새 매체 5곳은 옷차림 글만·본문 없음·하루 1~2개, 앞서 받던 패션 매체는 받는 규칙 그대로 재료 표시만', () => {
  for (const k of ADDED) {
    const s = C.newsSourceByKey(k);
    assert.deepEqual([s.style, s.only, s.brief, s.region, s.beat, s.extract, s.lang], [true, 'style', true, 'life', 'leisure', false, 'ko'], k);
    assert.ok(s.daily >= 1 && s.daily <= 2, k);
  }
  const old = C.STYLE_SOURCE_KEYS.filter(k => !ADDED.includes(k));
  assert.equal(C.STYLE_SOURCE_KEYS.length, 15); assert.equal(old.length, 10);
  for (const k of old) { const s = C.newsSourceByKey(k); assert.deepEqual([s.only, s.brief], [undefined, undefined], k); }
  assert.deepEqual(C.NEWS_CATALOG.filter(s => s.only || s.brief).map(s => s.key), ADDED);
  const pick = (k, title) => { const s = C.newsSourceByKey(k); return R.newsPick({source: s, list: s.lists[0], title, url: 'https://x.test/1'}); };
  assert.deepEqual(pick(ADDED[0], '회색 니트 입는 법'), {rank: 3, field: null});
  assert.equal(pick(ADDED[0], '연말 다이닝 네 곳'), null);
  assert.deepEqual(pick('news-vogue-kr', '연말 다이닝 네 곳'), {rank: 3, field: null}, '앞서 받던 매체는 그대로');
});

test('수집: 거른 글은 하루 칸을 쓰지 않고, 피드에 전문이 있어도 소개 앞 200자만 남긴다', async () => {
  const NOW = Date.parse('2026-12-25T03:00:00Z'), SB = 'https://synthetic.supabase.test', SECRET = 'synthetic-news-feed-cron-secret-0123456789abc', WS = 'a0000000-0000-4000-8000-000000000001';
  const src = C.newsSourceByKey('news-esquire-kr'), host = 'https://www.esquirekorea.co.kr';
  const item = (n, title) => `<item><title>${title}</title><link>${host}/article/${n}</link><description>${'가짜 소개 글 '.repeat(60)}</description><content:encoded>${'가짜 본문 문장입니다. '.repeat(80)}</content:encoded><pubDate>Fri, 25 Dec 2026 0${n}:00:00 +0000</pubDate></item>`;
  const xml = `<rss><channel>${[item(1, '연말 다이닝 네 곳'), item(2, '겨울 코트 특가 스타일링'), item(3, '회색 니트 입는 법'), item(0, '바지 밑단 길이 고르기')].join('')}</channel></rss>`;
  const posted = [], res = (v, s = 200) => new Response(v === null ? null : JSON.stringify(v), {status: s, headers: {'content-type': 'application/json'}});
  const doFetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET';
    if (u.origin === SB) {
      const p = u.pathname.replace('/rest/v1/', '');
      if (p === 'rpc/app_operator_feature_workspace') return res(WS);
      if (p === 'app_outside_sources' && method === 'GET') return res([{workspace_id: WS, source_key: src.key, enabled: true}]);
      if (p === 'app_news_articles' && method === 'POST') { const b = JSON.parse(init.body); posted.push(...b); return res(b.map(r => ({id: r.id, url_key: r.url_key})), 201); }
      return method === 'GET' ? res([]) : res(null, method === 'POST' ? 201 : 204);
    }
    if (u.href === `${host}/robots.txt`) return new Response('User-agent: *\nDisallow: /event/notice\nAllow: /', {headers: {'content-type': 'text/plain'}});
    assert.equal(u.href, src.lists[0], '피드와 robots 말고는 읽지 않음(글 쪽 안 열음)');
    return new Response(xml, {headers: {'content-type': 'application/rss+xml'}});
  };
  const h = H.createNewsFeedHandler({resolve: async () => ['93.184.216.34'], env: n => ({SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-role-key', NEWS_FEED_CRON_SECRET: SECRET})[n], fetch: doFetch, now: () => NOW, sleep: async () => {}, log: () => {}});
  const out = await (await h(new Request(`${SB}/functions/v1/news-feed?action=run`, {method: 'POST', headers: {[H.CRON_HEADER]: SECRET, 'content-type': 'application/json'}, body: JSON.stringify({step: 'media', source: src.key})}))).json();
  assert.deepEqual([out.listed, out.dropped], [4, 2]);
  assert.deepEqual(posted.map(r => r.title), ['회색 니트 입는 법', '바지 밑단 길이 고르기']);
  for (const r of posted) { assert.deepEqual([r.body, r.body_kind, r.state], [null, null, 'ok']); assert.ok(r.summary.length <= 201 && r.summary.startsWith('가짜 소개 글')); assert.doesNotMatch(JSON.stringify(r), /가짜 본문/); }
});

test('열기: 본문을 두지 않는 매체는 사람이 열거나 [원문 다시 가져오기]를 눌러도 글 쪽을 읽지 않고 저장하지 않는다(원문에서 보는 기사). 다른 매체는 그대로 읽는다', async () => {
  const SB = 'https://synthetic.supabase.test', JWT = 'synthetic.user.jwt-owner-0001', WS = 'a0000000-0000-4000-8000-000000000001', USER = 'b0000000-0000-4000-8000-000000000001', ID = 'e0000000-0000-4000-8000-000000000001';
  const res = (v, s = 200) => new Response(v === null ? null : JSON.stringify(v), {status: s, headers: {'content-type': 'application/json'}});
  const run = async (key, host, body, more = {}) => {
    const art = {id: ID, url: `https://${host}/article/1`, url_key: `${host}/article/1`, origin: 'site', lane: 'media', source_key: key, title: '가짜 니트 입는 법', lang: 'ko', state: 'ok', summary: '가짜 소개', body: null, body_kind: null, manual_at: null, ...more};
    const sites = [], writes = [];
    const doFetch = async (url, init = {}) => {
      const u = new URL(url), method = init.method ?? 'GET';
      if (u.origin !== SB) { sites.push(u.href); return u.pathname === '/robots.txt' ? new Response('User-agent: *\nAllow: /', {headers: {'content-type': 'text/plain'}}) : new Response(`<html><body><article>${'<p>가짜 본문 문장이 충분히 길게 이어집니다. 소매를 접고 단추를 풉니다.</p>'.repeat(12)}</article></body></html>`, {headers: {'content-type': 'text/html; charset=utf-8'}}); }
      if (u.pathname === '/auth/v1/user') return res({id: USER});
      const p = u.pathname.replace('/rest/v1/', '');
      if (p === 'app_workspace_members') return res([{workspace_id: WS}]);
      if (p === 'rpc/app_operator_feature_workspace') return res(WS);
      if (method !== 'GET' && !p.startsWith('rpc/')) writes.push(p);
      return method === 'GET' ? res(p === 'app_news_articles' ? [art] : []) : res(p.startsWith('rpc/') ? [] : null, p.startsWith('rpc/') ? 200 : 204);
    };
    const h = H.createNewsFeedHandler({resolve: async () => ['93.184.216.34'], env: k => ({SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-key', SUPABASE_ANON_KEY: 'synthetic-anon', NEWS_FEED_CRON_SECRET: 'x'.repeat(40)})[k], fetch: doFetch, now: () => Date.parse('2026-12-25T03:00:00Z'), sleep: async () => {}, log: () => {}, resolve: async () => ['93.184.216.34']});
    const r = await h(new Request(`${SB}/functions/v1/news-feed?action=open`, {method: 'POST', headers: {'content-type': 'application/json', authorization: `Bearer ${JWT}`}, body: JSON.stringify({id: ID, ...body})}));
    return {status: (await r.json()).status, sites, writes};
  };
  for (const k of ADDED) for (const body of [{}, {again: true}]) assert.deepEqual(await run(k, C.newsSourceByKey(k).hosts[0], body), {status: 'original_only', sites: [], writes: []}, k);
  assert.deepEqual(await run(ADDED[0], 'www.esquirekorea.co.kr', {again: true}, {body: '짧음', body_kind: 'full', manual_at: '2026-12-25T00:00:00Z'}), {status: 'original_only', sites: [], writes: []}, '손으로 넣은 짧은 본문을 원문으로 바꾸지도 않음');
  const other = await run('news-vogue-kr', 'www.vogue.co.kr', {}); assert.equal(other.status, 'ok'); assert.ok(other.sites.length && other.writes.includes('app_news_articles'), '앞서 받던 매체는 지금처럼 연다');
});
