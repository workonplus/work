// S53-6 NEWS-매체늘리기: 기본 켬 매체(on: true). 줄이 없는 '뉴스를 쓰는 작업공간'은 켬으로 보고, 끈 줄은 그대로 꺼진다.
// 네트워크 없음. 사이트·Supabase는 지어낸 응답이다(합성 글).
import test from 'node:test';
import assert from 'node:assert/strict';

const H = await import('../supabase/functions/news-feed/handler.ts');
const C = await import('../supabase/functions/_shared/news-catalog.ts');
const O = await import('../supabase/functions/_shared/outside-catalog.ts');
const NOW = Date.parse('2026-11-08T03:00:00Z');
const SB = 'https://synthetic.supabase.test', SERVICE = 'synthetic-service-role-key', SECRET = 'synthetic-news-feed-cron-secret-0123456789abc';
const WS1 = 'a0000000-0000-4000-8000-000000000001', WS2 = 'a0000000-0000-4000-8000-000000000002', WS3 = 'a0000000-0000-4000-8000-000000000003', WS4 = 'a0000000-0000-4000-8000-000000000004';
const FN = `${SB}/functions/v1/news-feed`;

// 공용 기사 표(app_news_articles, 작업공간 칸 없음)를 흉내 낸다: have = 이미 들어와 있는 공용 기사 줄({url_key?, title_key?}),
// unread = 본문 블록 줄이 아직 없는 기사 줄(본문 표시용, app_news_article_bodies: null), media = 키워드 단계가 읽는 최근 매체 기사 + 사람별 표시.
//   media 줄 모양: {id, workspace_id(표시 주인), title, title_ko, summary, keywords(그 사람 표시 칸), created_at} — 기사는 id마다 한 벌, 표시는 (workspace_id, id)마다.
// 옛 작업공간별 표(app_news_items·app_feed_bodies·app_news_id_map·app_now_details)·보충 함수(app_news_refs_sync)로 요청이 오면 기록하고 던진다(cron 뒤 비어 있어야 함).
const OLD_TABLES = /^(app_news_items|app_feed_bodies|app_news_id_map|app_now_details|rpc\/app_news_refs_sync)(\?|$|\/)/;
function world({sources, keywords, sites, have = [], unread = [], media = [], newsWs = WS1}) {
  const calls = [], old = [];
  const store = have.map((r, i) => ({id: r.id ?? `c0000000-0000-4000-8000-${String(900 + i).padStart(12, '0')}`, origin: 'site', ...r}));
  const marks = [];
  const res = (v, s = 200) => new Response(v === null ? null : JSON.stringify(v), {status: s, headers: {'content-type': 'application/json'}});
  const inList = name => JSON.parse(`[${(name ?? 'in.()').replace(/^in\.\(/, '').replace(/\)$/, '')}]`);
  const doFetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET', body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({url: u.href, method, body, prefer: init.headers?.Prefer});
    if (u.origin === SB) {
      const p = u.pathname.replace('/rest/v1/', ''), q = u.searchParams;
      if (OLD_TABLES.test(p)) { old.push(`${method} ${p}`); throw new Error('옛 표 요청: ' + method + ' ' + p); }
      // NEWS-운영자만(S63-03): 'outside' 키 작업공간은 정확히 한 곳(기본 WS1). 그 밖 작업공간은 켠 줄·키워드가 있어도 수집하지 않는다.
      if (p === 'rpc/app_operator_feature_workspace') return res(body?.p_feature === 'outside' ? newsWs : null);
      if (p === 'app_outside_sources' && method === 'GET') {
        let rows = sources;
        if (q.get('enabled') === 'is.true') rows = rows.filter(r => r.enabled === true);
        return res(rows.map(r => ({workspace_id: r.workspace_id, source_key: r.source_key, ...(q.get('select').includes('enabled') ? {enabled: r.enabled} : {})})));
      }
      if (p === 'app_news_keywords' && method === 'GET') {
        const only = q.get('workspace_id')?.match(/^in\.\((.*)\)$/)?.[1]?.split(',');
        return res(keywords.filter(k => !only || only.includes(k.workspace_id)));
      }
      if (p === 'app_news_articles' && method === 'GET') {
        const sel = q.get('select') ?? '';
        if (sel.includes('app_news_article_bodies') && q.get('app_news_article_bodies') === 'is.null') return res(unread.filter(r => q.get('lane') === `eq.${r.lane}` && q.get('source_key') === `eq.${r.source_key}`));
        // 겹침 거르기: 같은 주소(url_key)·같은 제목(title_key)의 공용 기사가 이미 있으면 넣지 않는다.
        if (q.get('url_key')?.startsWith('in.')) { const keys = inList(q.get('url_key')); return res(store.filter(r => keys.includes(r.url_key))); }
        if (q.get('title_key')?.startsWith('in.')) { const keys = inList(q.get('title_key')); return res(store.filter(r => r.title_key && keys.includes(r.title_key)).map(r => ({title_key: r.title_key}))); }
        // 키워드 단계(S59-1): 최근 매체 글(모든 작업공간 몫을 한 번에), created_at 이후, 새 것부터, 쪽(limit·offset). 기사는 id마다 한 벌.
        if (q.get('lane') === 'eq.media' && q.get('created_at')?.startsWith('gte.') && sel === 'id,title,title_ko,summary') {
          const since = q.get('created_at').slice(4);
          const byId = new Map(media.filter(r => r.created_at >= since).map(r => [r.id, r]));
          const rows = [...byId.values()].sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
          const off = Number(q.get('offset') || 0), lim = Number(q.get('limit') || 1000);
          return res(rows.slice(off, off + lim).map(r => ({id: r.id, title: r.title, title_ko: r.title_ko, summary: r.summary})));
        }
        return res([]);
      }
      // 사람별 표시(키워드): 읽기는 그 작업공간의 지금 표시, 쓰기는 calls에 남긴다.
      if (p === 'app_news_marks' && method === 'GET') {
        const ws = q.get('workspace_id')?.replace(/^eq\./, '');
        return res(media.filter(r => r.workspace_id === ws && r.keywords?.length).map(r => ({article_id: r.id, keywords: r.keywords})));
      }
      if (p === 'app_news_marks' && method === 'POST') { marks.push(...body); return res(null, 201); }
      if (p === 'app_news_articles' && method === 'POST') {
        const out = [];
        for (const r of body) {
          if (store.some(x => x.url_key === r.url_key)) continue;
          const row = {...r, id: `c0000000-0000-4000-8000-${String(store.length + 1).padStart(12, '0')}`}; store.push(row); out.push({id: row.id, url_key: row.url_key});
        }
        return res(out, 201);
      }
      return res(null, method === 'POST' ? 201 : 204);
    }
    const site = sites[u.href];
    if (site === undefined) return new Response('', {status: 404});
    return new Response(site.body, {status: site.status ?? 200, headers: {'content-type': site.type ?? 'text/plain', ...(site.headers ?? {})}});
  };
  const h = H.createNewsFeedHandler({resolve: async () => ['93.184.216.34'], env: n => ({SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: SERVICE, NEWS_FEED_CRON_SECRET: SECRET})[n], fetch: doFetch, now: () => NOW, sleep: async () => {}, log: () => {}});
  const cron = async (body) => { const j = await (await h(new Request(`${FN}?action=run`, {method: 'POST', headers: {[H.CRON_HEADER]: SECRET, 'content-type': 'application/json'}, body: JSON.stringify(body)}))).json(); assert.deepEqual(old, [], '옛 표·보충 함수로 요청이 가지 않는다'); return j; };
  return {calls, cron, fetch: doFetch, store, marks, old};
}

// 기본 켬 매체 전부(자기 RSS 16곳 + S59-1에 자기 RSS로 옮긴 6곳 — 구글 뉴스 매체 단위 줄은 없다).
const DEFAULT_ON = ['news-khan', 'news-ohmynews', 'news-hankyung', 'news-mk', 'news-sisain', 'news-newstapa',
  'news-hani', 'news-yna', 'news-donga', 'news-jtbc', 'news-sbs', 'news-nocut', 'news-chosun',
  'news-newsis', 'news-sedaily', 'news-imaeil',
  'news-worknworld', 'news-newsmin', 'news-redaily', 'news-laborplus', 'news-redian', 'news-mt'];
// S69 NEWS-사설칼럼: 신문 사설·칼럼 피드(실측 점검으로 열리는 것만). 기본 켬·다 받기·본문 안 읽음은 같고 묶음만 'opinion'.
const OPINION_ON = ['news-khan-opinion', 'news-hani-opinion', 'news-chosun-opinion', 'news-segye-opinion', 'news-hankyung-opinion'];
// S71-70 NEWS-수집처더하기(사용자 2026-11-26 "지금 니가 언급한 곳들 다 가져와"): 새 두 곳은 위와 같은 규칙,
// 앞서 있던 두 곳은 기본 켬으로만 바꿈(수집 때 본문 읽기 규칙 extract는 그대로).
const ADDED_ON = ['news-newscham', 'news-mediatoday'];
const TURNED_ON = ['news-labortoday', 'news-pressian'];
// NEWS-수집처늘리기(사용자 2026-11-28): 주제 묶음(AI 코딩·축구)과 사회·정치 양질 블로그 — 기본 켬·다 받기·본문 안 읽음, 맨 끝 순서(tests/news-more-sources.test.mjs).
const MORE_ON = ['news-simonwillison', 'news-lucumr', 'news-mitchellh', 'news-addyosmani', 'news-harperreed', 'news-martinfowler', 'news-latentspace', 'news-steipete', 'news-geeknews',
  'news-arseblog', 'news-arseblognews', 'news-spielverlagerung', 'news-mastermind', 'news-analyticsfc', 'news-slownews', 'news-guardian-opinion', 'news-noahpinion', 'news-lpeproject', 'news-opendemocracy', 'news-phenomenalworld', 'news-nlr-sidecar',
  // READ-큐레이션(2026-12-04): 취미·생활·책·문화·역사 묶음과 AI 코딩·축구 추가분(tests/news-reading-curation.test.mjs)
  'news-gqkorea', 'news-putthison', 'news-permanentstyle', 'news-heddels', 'news-ivystyle', 'news-dieworkwear', 'news-dezeen-interiors', 'news-designmilk', 'news-guardian-gardens', 'news-guardian-food', 'news-bonappetit', 'news-saveur', 'news-parisreview', 'news-lithub', 'news-electricliterature', 'news-wwb', 'news-guardian-books', 'news-guardian-film', 'news-guardian-music', 'news-pitchfork', 'news-quietus', 'news-bandcampdaily', 'news-mubi', 'news-letterboxd', 'news-filmcomment', 'news-khan-culture', 'news-idology', 'news-smithsonian-history', 'news-publicdomainreview', 'news-jstordaily', 'news-medievalists', 'news-ageofrevolutions', 'news-historyextra', 'news-chinaheritage', 'news-historyworkshop', 'news-sslh', 'news-madeinchina', 'news-monthlyreview', 'news-historicalmaterialism', 'news-oneusefulthing', 'news-registerspill', 'news-guardian-football',
  // READ-한국어매체(2026-12-05): 한국어 취미·생활·책·문화 매체 10곳(tests/news-reading-curation.test.mjs)
  'news-vogue-kr', 'news-wkorea', 'news-allurekorea', 'news-maisonkorea', 'news-noblesse', 'news-readersnews', 'news-mhns', 'news-chosun-culture', 'news-yna-culture', 'news-segye-culture',
  // 옷차림 글(옷장 스타일, 2026-12-25): tests/style-read.test.mjs
  'news-esquire-kr', 'news-the-edit', 'news-arena-kr', 'news-bazaar-kr', 'news-elle-kr'];

test('카탈로그: 종합지는 기본 켬·다 받기(NEWS-다받기 11/09)·수집 때 본문 안 읽음, 주소는 https, 화면 목록에 on이 실림', () => {
  // 기본 켬 매체는 이 목록과 정확히 같아야 한다(카탈로그에 줄을 더하면 여기도 고친다).
  assert.deepEqual(C.NEWS_CATALOG.filter(x => x.on === true).map(x => x.key).sort(), [...DEFAULT_ON, ...OPINION_ON, ...ADDED_ON, ...TURNED_ON, ...MORE_ON].sort());
  for (const key of OPINION_ON) {
    const s = C.newsSourceByKey(key);
    assert.deepEqual([s.on, s.take, s.extract, s.region, s.lang, s.sections], [true, 'all', false, 'opinion', 'ko', ['opinion']], key);
    assert.equal(s.lists.length, 1, key);
    for (const l of s.lists) { const u = new URL(l); assert.equal(u.protocol, 'https:'); assert.ok(s.hosts.includes(u.hostname), l); assert.ok(O.allowedUrl(s, l), l); }
    assert.equal(C.publicNewsCatalog().find(x => x.key === key).region, 'opinion', '화면 목록은 사설·칼럼 묶음');
  }
  for (const key of [...DEFAULT_ON, ...ADDED_ON]) {
    const s = C.newsSourceByKey(key);
    assert.ok(s, key);
    assert.equal(s.on, true); assert.equal(s.take, 'all'); assert.equal(s.extract, false); assert.equal(s.region, 'domestic');
    for (const l of s.lists) { const u = new URL(l); assert.equal(u.protocol, 'https:'); assert.ok(s.hosts.includes(u.hostname), l); assert.ok(O.allowedUrl(s, l), `주소 검사 통과(쿼리 포함): ${l}`); }
  }
  // 앞서 있던 매체는 기본 켬이 아니다(사용자가 켠 것만 — 지금 동작 유지).
  for (const key of ['news-beminor', 'news-psi', 'news-itf', 'news-labourstart']) assert.equal(C.newsSourceByKey(key).on, undefined, key);
  for (const key of TURNED_ON) { const s = C.newsSourceByKey(key); assert.equal(s.on, true, key); assert.equal(s.take, 'all', key); assert.notEqual(s.extract, false, `${key}: 본문 읽기 규칙 그대로`); }
  const pub = C.publicNewsCatalog();
  assert.equal(pub.find(s => s.key === 'news-khan').on, true);
  assert.equal(pub.find(s => s.key === 'news-beminor').on, false);
  for (const s of pub) assert.deepEqual(Object.keys(s).sort(), ['key', 'lang', 'name', 'on', 'region'], '주소·규칙은 화면에 싣지 않음');
});

test('기본 켬: 줄 없는 뉴스 작업공간만 켬 줄을 만들고 읽는다, 끈 줄·뉴스 안 쓰는 곳은 건드리지 않음, 키워드 상관없이 다 받음', async () => {
  const s = C.newsSourceByKey('news-khan');
  const rss = `<rss><channel>
<item><title>합성 철도 파업 기사</title><link>https://www.khan.co.kr/article/202611080001</link><description>합성 소개</description><dc:date>2026-11-08T09:00:00+09:00</dc:date></item>
<item><title>합성 날씨 기사</title><link>https://www.khan.co.kr/article/202611080002</link><description>합성 소개</description></item>
</channel></rss>`;
  const sites = {'https://www.khan.co.kr/robots.txt': {body: 'User-agent: *\nAllow: /\n'}};
  for (const l of s.lists) sites[l] = {body: rss, type: 'application/rss+xml'};
  const w = world({
    sources: [
      {workspace_id: WS1, source_key: 'news-beminor', enabled: true}, // 뉴스 씀, khan 줄 없음 → 기본 켬
      {workspace_id: WS2, source_key: 'news-khan', enabled: false}, // 끔 → 그대로 꺼짐
    ],
    keywords: [{workspace_id: WS1, word: '철도'}, {workspace_id: WS2, word: '철도'}, {workspace_id: WS3, word: '버스'}], // WS3: 키워드만 있음 → 기본 켬, 맞는 글 없음. WS4: 뉴스 안 씀
    sites,
  });
  const out = await w.cron({step: 'media', source: 'news-khan'});
  assert.equal(out.ok, true); assert.equal(out.status, 'ok');
  const made = w.calls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/app_outside_sources'));
  assert.equal(made.length, 1);
  assert.match(made[0].prefer, /ignore-duplicates/, '사용자가 그사이 끈 줄을 덮지 않음');
  // S63-03 NEWS-운영자만: 'outside' 키 작업공간(WS1)만. 키워드만 있는 WS3도 키가 없어 켬 줄을 만들지 않는다.
  assert.deepEqual(made[0].body.map(r => [r.workspace_id, r.source_key, r.enabled]).sort(), [[WS1, 'news-khan', true]]);
  assert.ok(!JSON.stringify(made[0].body).includes(WS4) && !JSON.stringify(made[0].body).includes(WS2) && !JSON.stringify(made[0].body).includes(WS3));
  const items = posted(w);
  // 공용 기사는 한 벌(작업공간 칸 없음): 섹션 피드 셋이 같은 글을 실어도 주소(url_key) 겹침 막기로 한 줄만 남는다.
  assert.ok(items.every(i => !('workspace_id' in i) && !('keywords' in i)), '공용 기사 줄에는 작업공간·키워드 칸 없음');
  const got = [...new Set(items.map(i => [i.source_key, i.lane, i.url].join('|')))].sort();
  const want = ['202611080001', '202611080002'].map(n => ['news-khan', 'media', `https://www.khan.co.kr/article/${n}`].join('|')).sort();
  assert.deepEqual(got, want, '켠 작업공간(WS1) 몫으로 키워드와 상관없이 두 글 모두(날씨 글 포함) — 끈 WS2·키 없는 WS3·뉴스 안 쓰는 WS4 몫은 없음');
  assert.equal(w.store.length, 2, '공용 기사는 글마다 한 줄');
  // 키워드는 내 표시(app_news_marks): 켠 WS1의 키워드(철도)만, 철도 글에만. WS2·WS3 키워드는 표시하지 않는다.
  const rail = w.store.find(r => r.url.endsWith('0001'));
  // (섹션 피드마다 같은 글을 만나 같은 표시를 다시 적지만 DB는 (작업공간, 기사) 한 줄로 합친다 — 같은 값끼리 모아 본다.)
  assert.deepEqual([...new Set(w.marks.map(m => JSON.stringify([m.workspace_id, m.article_id, m.keywords])))].map(x => JSON.parse(x)), [[WS1, rail.id, ['철도']]]);
  assert.equal(out.raw, 6, '섹션 피드 셋 × 글 칸 둘'); assert.equal(out.listed, 6);
  const status = w.calls.find(c => c.method === 'PATCH' && c.url.includes('/rest/v1/app_outside_sources'));
  assert.ok(status.url.includes(WS1) && !status.url.includes(WS3) && !status.url.includes(WS2));
  assert.equal(w.calls.filter(c => c.url.startsWith('https://www.khan.co.kr/article/')).length, 0, '수집 때 글 쪽은 읽지 않음(extract:false)');
});

test('기본 켬이 아닌 매체는 지금처럼 켠 줄만 읽고 줄을 만들지 않음', async () => {
  const w = world({sources: [{workspace_id: WS1, source_key: 'news-khan', enabled: true}], keywords: [{workspace_id: WS3, word: '철도'}], sites: {}});
  const out = await w.cron({step: 'media', source: 'news-beminor'});
  assert.equal(out.status, 'no_workspace');
  assert.equal(w.calls.filter(c => c.method === 'POST' && !c.url.includes('/rest/v1/rpc/')).length, 0);
});

test('run_plan: 기본 켬 매체는 뉴스 쓰는 작업공간이 있을 때만 계획에 들어감', async () => {
  const plan = async (sources, keywords) => {
    const w = world({sources, keywords, sites: {}});
    const h = H.createNewsFeedHandler({resolve: async () => ['93.184.216.34'], env: n => ({SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: SERVICE, NEWS_FEED_CRON_SECRET: SECRET})[n], fetch: (u, i) => w.fetch(u, i), now: () => NOW, sleep: async () => {}, log: () => {}});
    return (await h(new Request(`${FN}?action=run_plan`, {method: 'POST', headers: {[H.CRON_HEADER]: SECRET, 'content-type': 'application/json'}, body: '{}'}))).json();
  };
  const on = await plan([], [{workspace_id: WS1, word: '철도'}]);
  assert.deepEqual(on.media.sort(), [...DEFAULT_ON, ...OPINION_ON, ...ADDED_ON, ...TURNED_ON, ...MORE_ON].sort());
  const off = await plan([], []);
  assert.deepEqual(off.media, [], '뉴스를 안 쓰는 작업공간뿐이면 읽지 않음');
});

// NEWS-다받기(11/09): 피드 하나를 통째로(MEDIA_LIST_LIMIT) 받는다 — 30건에서 끊지 않음.
test('다 받기: 섹션 피드 하나에 글 120건이면 120건 모두 넣는다(키워드 없어도)', async () => {
  const s = C.newsSourceByKey('news-yna');
  const items = Array.from({length: 120}, (_, i) => `<item><title>합성 기사 ${i}</title><link>https://www.yna.co.kr/view/SYN${String(i).padStart(4, '0')}</link><description>합성 소개</description></item>`).join('');
  const sites = {'https://www.yna.co.kr/robots.txt': {body: 'User-agent: *\nAllow: /\n'}};
  s.lists.forEach((l, k) => { sites[l] = {body: k === 0 ? `<rss><channel>${items}</channel></rss>` : '<rss><channel></channel></rss>'}; });
  const w = world({sources: [{workspace_id: WS1, source_key: 'news-yna', enabled: true}], keywords: [], sites});
  const out = await w.cron({step: 'media', source: 'news-yna'});
  assert.equal(out.status, 'ok'); assert.equal(out.raw, 120); assert.equal(out.listed, 120);
  assert.ok(H.MEDIA_LIST_LIMIT >= 120, '가장 큰 피드(연합 섹션 120)보다 커야 함');
  assert.equal(new Set(posted(w).map(r => r.url)).size, 120);
  assert.equal(w.store.length, 120, '공용 기사 120줄');
});

// NEWS-새매체글없음: 피드는 읽혔는데(성공) 글 링크가 허용 호스트·https 밖이면 글이 0건 — raw·listed 숫자로 구분된다.
test('진단 숫자: 링크가 http이거나 다른 호스트면 raw는 세고 listed는 0(성공으로 적히지만 글 0건)', async () => {
  const s = C.newsSourceByKey('news-ohmynews');
  const rss = `<rss><channel>
<item><title>합성 기사 http</title><link>http://www.ohmynews.com/NWS_Web/View/at_pg.aspx?CNTN_CD=A0000000001</link></item>
<item><title>합성 기사 남의 호스트</title><link>https://other.example.org/a/1</link></item>
</channel></rss>`;
  const sites = {'https://rss.ohmynews.com/robots.txt': {body: ''}};
  for (const l of s.lists) sites[l] = {body: rss};
  const w = world({sources: [{workspace_id: WS1, source_key: 'news-ohmynews', enabled: true}], keywords: [], sites});
  const out = await w.cron({step: 'media', source: 'news-ohmynews'});
  assert.equal(out.status, 'ok'); assert.equal(out.raw, 6); assert.equal(out.listed, 0); assert.equal(out.inserted, 0);
});

test('화면 catalog: 이번 달 AI 한도 닿음은 예/아니오만(ai.month_capped), 금액은 싣지 않음', async () => {
  const M = await import('../app/news-clipping-model.mjs');
  assert.equal(M.aiCapped({ai: {month_capped: true}}), true);
  assert.equal(M.aiCapped({ai: {month_capped: 'yes'}}), false);
  assert.equal(M.aiCapped({}), false);
  assert.match(M.AI_CAP_NOTE, /AI 한도/);
});

// ---- S59-1 NEWS-못넣은곳대안 뒤처리: 구글 뉴스 길을 버리고, 길이 있는 6곳은 자기 RSS 줄, 길이 없는 8곳은 매체 목록에서 뺀다 ----------
// 11/11 CC 크롬 확인(robots.txt `User-agent: *` 묶음 + 피드) 결과대로. 네트워크 없음 — 글·주소는 모두 지어낸 것.
const NEW_RSS = {
  'news-worknworld': ['https://worknworld.kctu.org/rss/allArticle.xml', ['worknworld.kctu.org']],
  'news-newsmin': ['https://www.newsmin.co.kr/news/feed/', ['www.newsmin.co.kr', 'newsmin.co.kr']],
  'news-redaily': ['https://www.redaily.co.kr/rss/allArticle.xml', ['www.redaily.co.kr', 'redaily.co.kr']],
  'news-laborplus': ['https://www.laborplus.co.kr/rss/allArticle.xml', ['www.laborplus.co.kr', 'laborplus.co.kr']],
  'news-redian': ['https://www.redian.org/rss/allArticle.xml', ['www.redian.org', 'redian.org']],
  'news-mt': ['https://rss.mt.co.kr/mt_news.xml', ['rss.mt.co.kr', 'www.mt.co.kr', 'mt.co.kr']],
};
// S71-70: news-mediatoday는 분야 목록 쪽(HTML)으로 다시 넣었다(같은 키 — 예전 켬·끔 줄이 그대로 이어진다).
const REMOVED = ['news-edaily', 'news-kyeonggi', 'news-kyeongin', 'news-newsone', 'news-busan', 'news-kookje', 'news-yeongnam'];
const outside = w => w.calls.filter(c => !c.url.startsWith(SB));
const posted = w => w.calls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/app_news_articles')).flatMap(c => c.body);
const rssOf = items => `<rss><channel>${items.join('')}</channel></rss>`;
const rItem = (title, link, desc = '') => `<item><title>${title}</title><link>${link}</link>${desc ? `<description>${desc}</description>` : ''}<pubDate>Sun, 08 Nov 2026 01:00:00 GMT</pubDate></item>`;

test('카탈로그(S59-1): 길이 있는 6곳은 자기 RSS 줄(기본 켬·다 받기·본문 안 읽음), 길이 없는 8곳은 매체 목록에 없다, 구글 뉴스를 읽는 줄·부품이 없다', async () => {
  for (const [key, [list, hosts]] of Object.entries(NEW_RSS)) {
    const s = C.newsSourceByKey(key);
    assert.ok(s, key);
    assert.deepEqual([s.mode, s.lists, s.hosts], ['rss', [list], hosts], key);
    assert.deepEqual([s.on, s.take, s.extract, s.region, s.lang, s.group], [true, 'all', false, 'domestic', 'ko', 'movement'], `${key}: 다른 국내 매체와 같은 규칙`);
    assert.equal(s.google, undefined, key);
    assert.ok(O.allowedUrl(s, list), `${key}: 피드 주소가 주소 검사를 통과(https·허용 호스트)`);
  }
  // http 글 링크를 https로 받는 설정은 노동과세계 한 곳뿐(다른 매체는 https 글 링크만).
  assert.deepEqual(C.NEWS_CATALOG.filter(s => s.httpsLinks === true).map(s => s.key), ['news-worknworld']);
  // 뺀 8곳: 카탈로그·화면 목록·키 목록 어디에도 없다(수집기·매체 선택 창이 카탈로그만 본다). 이미 받은 글·켬 줄은 DB에 그대로 둔다(이 PR은 DB를 건드리지 않음).
  for (const key of REMOVED) {
    assert.equal(C.newsSourceByKey(key), null, key);
    assert.ok(!C.NEWS_SOURCE_KEYS.includes(key), key);
    assert.ok(!C.publicNewsCatalog().some(s => s.key === key), key);
  }
  // 구글 뉴스 검색 RSS는 robots 금지(S58-9) — 그 호스트를 읽는 카탈로그 줄도, 주소를 만드는 부품도 없다.
  for (const s of C.NEWS_CATALOG) {
    assert.ok(!s.hosts.includes('news.google.com'), s.key);
    for (const l of s.lists) assert.notEqual(new URL(l).hostname, 'news.google.com', s.key);
  }
  for (const name of ['GOOGLE_NEWS', 'GOOGLE_NEWS_HOST', 'googleNewsUrl', 'googleSiteUrl', 'isGoogleSite']) assert.equal(C[name], undefined, name);
  // 남은 6곳은 예전 자리 그대로(키 순서): 앞선 매체의 순서가 그대로다.
  assert.deepEqual([...C.NEWS_SOURCE_KEYS], ['news-labortoday', 'news-beminor', 'news-pressian', 'news-khan', 'news-ohmynews', 'news-hankyung', 'news-mk', 'news-sisain',
    'news-newstapa', 'news-hani', 'news-yna', 'news-donga', 'news-jtbc', 'news-sbs', 'news-nocut', 'news-chosun', 'news-newsis', 'news-sedaily', 'news-imaeil',
    'news-psi', 'news-itf', 'news-labourstart', 'news-worknworld', 'news-newsmin', 'news-redaily', 'news-laborplus', 'news-redian', 'news-mt', ...ADDED_ON, ...OPINION_ON, ...MORE_ON]);
  // 키는 카탈로그 파일에 줄마다 글자 그대로(`{ key: "news-…"`) 적혀 있다 — 색 표 시험(tests/news-colors.test.mjs)이 파일을 글자로 읽어 키를 찾는다.
  const {readFileSync} = await import('node:fs');
  const written = [...readFileSync(new URL('../supabase/functions/_shared/news-catalog.ts', import.meta.url), 'utf8').matchAll(/^\s*\{?\s*key: "([a-z-]+)"/gm)].map(m => m[1]);
  assert.deepEqual(written, [...C.NEWS_SOURCE_KEYS], '카탈로그 키 전부가 파일에서 글자로 읽힌다(같은 순서)');
  assert.equal(new Set(C.NEWS_SOURCE_KEYS).size, C.NEWS_SOURCE_KEYS.length);
  assert.equal(new Set(C.NEWS_CATALOG.map(s => s.name)).size, C.NEWS_CATALOG.length);
});

test('새 RSS 줄(참여와혁신): 키워드 상관없이 전부 받고, 켠 키워드가 든 글은 그 작업공간의 내 표시(app_news_marks)에 키워드를 적는다', async () => {
  const s = C.newsSourceByKey('news-laborplus');
  const feed = rssOf([rItem('합성 철도 파업 기사', 'https://www.laborplus.co.kr/news/articleView.html?idxno=1', '합성 소개'),
    rItem('합성 날씨 기사', 'https://www.laborplus.co.kr/news/articleView.html?idxno=2', '합성 버스 소개')]);
  const w = world({
    sources: [{workspace_id: WS1, source_key: 'news-laborplus', enabled: true}, {workspace_id: WS2, source_key: 'news-laborplus', enabled: true}],
    keywords: [{workspace_id: WS1, word: '철도'}, {workspace_id: WS1, word: '파업'}, {workspace_id: WS2, word: '버스'}],
    sites: {'https://www.laborplus.co.kr/robots.txt': {body: 'User-agent: *\nDisallow: /admin/\n'}, [s.lists[0]]: {body: feed, type: 'application/xml'}},
  });
  const out = await w.cron({step: 'media', source: 'news-laborplus'});
  // S63-03 NEWS-운영자만: 'outside' 키 작업공간(WS1)만 몫으로 센다. WS2는 켠 줄·키워드가 있어도 표시가 없다.
  assert.deepEqual([out.status, out.raw, out.listed, out.inserted], ['ok', 2, 2, 2]);
  assert.deepEqual(posted(w).map(r => [r.title, r.lane, r.source_key, r.publisher]).sort(), [
    ['합성 철도 파업 기사', 'media', 'news-laborplus', '참여와혁신'],
    ['합성 날씨 기사', 'media', 'news-laborplus', '참여와혁신'],
  ].sort(), '기사는 한 벌(작업공간·키워드 칸 없음), 소개 글자도 본다');
  assert.ok(posted(w).every(r => !('workspace_id' in r) && !('keywords' in r)));
  const title = id => w.store.find(r => r.id === id).title;
  assert.deepEqual(w.marks.map(m => [m.workspace_id, title(m.article_id), m.keywords]), [[WS1, '합성 철도 파업 기사', ['철도', '파업']]],
    '내 표시는 그 작업공간 키워드만(WS2 키워드 버스가 섞이지 않음), 키워드가 든 글에만');
  assert.deepEqual([...new Set(outside(w).map(c => c.url))].sort(), ['https://www.laborplus.co.kr/robots.txt', s.lists[0]].sort(), '읽은 주소는 그 매체 robots.txt와 피드뿐(글 쪽은 수집 때 안 읽음)');
});

test('노동과세계(httpsLinks): 피드는 https, 글 링크 http는 같은 호스트만 https로 받는다 — http 주소는 요청하지 않고, 다른 호스트·포트 붙은 http 링크는 빠진다', async () => {
  const s = C.newsSourceByKey('news-worknworld');
  const feed = rssOf([
    rItem('합성 노동 기사 하나', 'http://worknworld.kctu.org/news/articleView.html?idxno=1'),
    rItem('합성 노동 기사 둘', '<![CDATA[http://worknworld.kctu.org/news/articleView.html?idxno=2]]>'),
    rItem('합성 노동 기사 셋', 'https://worknworld.kctu.org/news/articleView.html?idxno=3'),
    rItem('합성 남의 기사', 'http://other.example.org/news/4'),
    rItem('합성 포트 기사', 'http://worknworld.kctu.org:8080/news/5'),
    `<item><title>합성 guid 기사</title><guid>http://WORKNWORLD.kctu.org/news/articleView.html?idxno=6</guid></item>`,
  ]);
  const w = world({
    sources: [{workspace_id: WS1, source_key: 'news-worknworld', enabled: true}], keywords: [],
    sites: {'https://worknworld.kctu.org/robots.txt': {body: 'User-agent: *\nDisallow: /admin/\n'}, [s.lists[0]]: {body: feed, type: 'application/xml'}},
  });
  const out = await w.cron({step: 'media', source: 'news-worknworld'});
  assert.deepEqual([out.status, out.raw, out.listed, out.inserted], ['ok', 6, 4, 4]);
  assert.deepEqual(posted(w).map(r => r.url), [1, 2, 3, 6].map(n => `https://worknworld.kctu.org/news/articleView.html?idxno=${n}`));
  assert.ok(outside(w).every(c => c.url.startsWith('https://worknworld.kctu.org/')), 'http 주소·남의 호스트는 요청하지 않음');
  // 바꾸기는 그 매체 hosts의 글 링크만: 설정이 없는 매체 글은 그대로, 다른 호스트는 그대로(그래서 http면 주소 검사에서 빠진다).
  const khan = C.newsSourceByKey('news-khan');
  const x = rssOf([rItem('a', 'http://www.khan.co.kr/a/1')]);
  assert.equal(H.httpsLinkXml(khan, x), x);
  assert.equal(H.httpsLinkXml(s, rssOf([rItem('a', 'http://evil.example/worknworld.kctu.org/1')])), rssOf([rItem('a', 'http://evil.example/worknworld.kctu.org/1')]));
  assert.equal(H.httpsLinkXml(s, rssOf([rItem('a', 'http://worknworld.kctu.org.evil.example/1')])), rssOf([rItem('a', 'http://worknworld.kctu.org.evil.example/1')]));
  assert.equal(H.httpsLinkXml(s, '<feed><link href="http://worknworld.kctu.org/a/1"/></feed>'), '<feed><link href="https://worknworld.kctu.org/a/1"/></feed>');
  // 카탈로그 줄의 http 허용(httpHosts)은 없다 — 수집기는 https만 읽는다.
  assert.equal(s.httpHosts, undefined);
  assert.equal(O.allowedUrl(s, 'http://worknworld.kctu.org/news/articleView.html?idxno=1'), null);
});

test('머니투데이: 피드 호스트 robots.txt가 허용 호스트(https)의 없는 쪽(404)으로 넘기면 robots.txt 없음(전부 허용)으로 보고 읽는다, http로 넘기면 따라가지 않는다', async () => {
  const s = C.newsSourceByKey('news-mt');
  // S63-10: 머니투데이는 섞인 피드(기본 경제)라 노동·공공 낱말이 없는 글은 받지 않는다(news-rank.ts) — 이 시험은 robots 길을 보므로 받는 글로 둔다.
  const feed = rssOf([rItem('합성 임금 협상 기사', 'https://www.mt.co.kr/economy/2026/11/08/2026110800001', '합성 소개')]);
  const run = async robots => {
    const w = world({sources: [{workspace_id: WS1, source_key: 'news-mt', enabled: true}], keywords: [],
      sites: {'https://rss.mt.co.kr/robots.txt': {status: 301, headers: {location: robots}, body: ''}, 'https://www.mt.co.kr/robots.txt': {status: 404, body: ''},
        [s.lists[0]]: {body: feed, type: 'application/xml'}}});
    return [await w.cron({step: 'media', source: 'news-mt'}), w];
  };
  const [ok, w1] = await run('https://www.mt.co.kr/robots.txt');
  assert.deepEqual([ok.status, ok.raw, ok.listed, ok.inserted], ['ok', 1, 1, 1]);
  assert.deepEqual(outside(w1).map(c => c.url), ['https://rss.mt.co.kr/robots.txt', 'https://www.mt.co.kr/robots.txt', s.lists[0]]);
  assert.equal(posted(w1)[0].url, 'https://www.mt.co.kr/economy/2026/11/08/2026110800001');
  // http로 넘기거나 허용 밖 호스트로 넘기면 robots.txt를 못 읽은 것 — 피드를 읽지 않는다(우회 없음).
  for (const bad of ['http://www.mt.co.kr/robots.txt', 'https://elsewhere.example.org/robots.txt']) {
    const [no, w2] = await run(bad);
    assert.deepEqual([no.status, no.inserted], ['robots_unreachable', 0], bad);
    assert.deepEqual(outside(w2).map(c => c.url), ['https://rss.mt.co.kr/robots.txt'], bad);
  }
});

// ---- robots 판정은 그대로(S58-9에서 고정한 모양) ------------------------------------------------------------------------
// 구글 뉴스 robots.txt 모양('전부 금지 + 짧은 허용 목록', /rss/ 허용 줄 없음 — 제3자 기록의 모양, docs/design/news-google-site-robots.md 2.3)에서
// 검색 RSS는 표준대로 '금지'다. 이 길을 버린 까닭이 해석 오류가 아니라 실제 금지임을 판정 함수로 남겨 둔다.
const GOOGLE_ROBOTS_SHAPE = 'User-agent: *\nDisallow: /\nAllow: /$\nAllow: /home\nAllow: /topics/\nAllow: /publications/\nAllow: /stories/\nAllow: /swg/\n';
test('robots 판정 그대로: 구글 뉴스 모양에서 검색 RSS는 금지, 허용 목록 경로만 열린다(가장 긴 규칙·$ 끝 표시)', async () => {
  const P = await import('../supabase/functions/outside-feed/parse.ts');
  const allows = path => P.robotsAllows(GOOGLE_ROBOTS_SHAPE, H.ROBOTS_AGENT, path);
  assert.deepEqual(['/', '/home', '/topics/x', '/stories/x?hl=ko'].map(allows), [true, true, true, true]);
  assert.deepEqual(['/rss/search', '/rss/search?q=site:example.org%20when:1d', '/rss/articles/SYN1?oc=5', '/rss'].map(allows), [false, false, false, false]);
  assert.equal(P.robotsAllows(GOOGLE_ROBOTS_SHAPE + 'Allow: /rss/\n', H.ROBOTS_AGENT, '/rss/search?q=x'), true, '막는 까닭은 /rss/ 허용 줄이 없어서다');
  assert.equal(H.ROBOTS_AGENT, 'Web2NewsFeed');
});

test('robots 판정 그대로: 매체 robots.txt가 피드 경로를 막으면(미디어오늘 모양 Disallow:/rss/) robots로 적고 피드를 요청하지 않는다', async () => {
  const s = C.newsSourceByKey('news-redian');
  const w = world({sources: [{workspace_id: WS1, source_key: 'news-redian', enabled: true}], keywords: [],
    sites: {'https://www.redian.org/robots.txt': {body: 'User-agent: *\nDisallow:/rss/\n'}, [s.lists[0]]: {body: rssOf([rItem('합성', 'https://www.redian.org/a/1')]), type: 'application/xml'}}});
  const out = await w.cron({step: 'media', source: 'news-redian'});
  assert.deepEqual([out.status, out.raw, out.inserted], ['robots', 0, 0]);
  assert.deepEqual(outside(w).map(c => new URL(c.url).pathname), ['/robots.txt']);
  assert.deepEqual(w.calls.filter(c => c.method === 'PATCH' && c.url.includes('/rest/v1/app_outside_sources')).map(c => c.body), [{last_error: 'robots'}]);
});

// ---- S59-1 NEWS-키워드살리기: 키워드 단계는 받은 매체 글에 키워드를 적는다(밖으로 요청 없음) ------------------------------
// 키워드 단계가 읽는 매체 기사 + 사람별 표시. 기사는 id마다 한 벌, 표시(keywords)는 (작업공간 ws, 기사 id)마다 따로.
const M = (id, ws, title, keywords = [], more = {}) => ({id: `d0000000-0000-4000-8000-${String(id).padStart(12, '0')}`, workspace_id: ws, lane: 'media', title, title_ko: null, summary: null, keywords, created_at: '2026-11-07T00:00:00Z', ...more});
const markPosts = w => w.calls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/app_news_marks'));
const markClears = w => w.calls.filter(c => c.method === 'PATCH' && c.url.includes('/rest/v1/app_news_marks'));
const finalKeywords = w => {
  const out = {};
  for (const c of markPosts(w)) for (const m of c.body) out[m.article_id] = [m.workspace_id, m.keywords];
  for (const c of markClears(w)) {
    const u = new URL(c.url);
    for (const id of u.searchParams.get('article_id').replace(/^in\.\(|\)$/g, '').split(',')) out[id] = [u.searchParams.get('workspace_id').replace(/^eq\./, ''), c.body.keywords];
  }
  return out;
};

test('키워드 단계: 밖으로 요청하지 않고, 최근 받은 공용 매체 기사에 켠 키워드를 내 표시(app_news_marks)로 적는다 — 새 키워드는 더하고 끈·지운 키워드는 빼며, 작업공간마다 자기 키워드만', async () => {
  // 표시는 (작업공간, 기사)마다. 기사 1~7은 모두 공용 기사(작업공간 몫이 아님) — 7번은 예전엔 WS2 줄이었지만 이제 WS1 키워드도 맞으면 WS1 표시가 생긴다.
  const media = [
    M(1, WS1, '합성 철도 기사'), M(2, WS1, '합성 철도 파업 소식', ['철도']), M(3, WS1, '합성 날씨', ['옛말']), M(4, WS1, '합성 철도', ['철도']),
    M(5, WS1, 'Synthetic strike', [], {title_ko: '합성 파업 번역 제목'}), M(6, WS1, '합성 제목', [], {summary: '요약에 철도'}),
    M(7, WS2, '합성 버스 파업'), M(8, WS1, '합성 철도 옛 글', [], {created_at: '2026-10-20T00:00:00Z'}),
  ];
  const w = world({sources: [], keywords: [{workspace_id: WS1, word: '철도'}, {workspace_id: WS1, word: '파업'}, {workspace_id: WS2, word: '버스'}], sites: {}, media});
  const out = await w.cron({step: 'keywords'});
  // S63-03 NEWS-운영자만: 'outside' 키 작업공간(WS1)만 표시한다 — WS2의 키워드(버스)는 표시하지 않는다. 읽은 기사는 7일 안 공용 기사 7건(8번은 7일 넘음).
  assert.deepEqual(out, {ok: true, step: 'keywords', workspaces: 1, scanned: 7, done: 6, deferred: 0});
  assert.equal(outside(w).length, 0, '구글 뉴스든 어디든 밖으로 요청하지 않는다');
  const id = n => M(n).id;
  assert.deepEqual(finalKeywords(w), {
    [id(1)]: [WS1, ['철도']], [id(2)]: [WS1, ['철도', '파업']], [id(3)]: [WS1, []],
    [id(5)]: [WS1, ['파업']], [id(6)]: [WS1, ['철도']], [id(7)]: [WS1, ['파업']],
  }, '바뀌는 표시만(4는 그대로), 7일 넘은 글(8)은 보지 않음, 키 없는 WS2 표시는 만들지 않음(WS1 표시만)');
  // 새·바뀐 표시는 한 번에 묶어 적고(POST 하나, merge), 지운 키워드는 표시 칸(keywords·updated_at)만 비운다 — 별표·폴더·숨김은 건드리지 않음.
  assert.equal(markPosts(w).length, 1); assert.match(markPosts(w)[0].prefer, /merge-duplicates/);
  for (const m of markPosts(w)[0].body) assert.deepEqual(Object.keys(m).sort(), ['article_id', 'keywords', 'updated_at', 'workspace_id']);
  assert.equal(markClears(w).length, 1);
  for (const c of markClears(w)) assert.deepEqual(Object.keys(c.body).sort(), ['keywords', 'updated_at']);
  assert.ok(![...markPosts(w), ...markClears(w)].some(c => JSON.stringify(c.body ?? '').includes(WS2) || c.url.includes(WS2)), 'WS2 표시는 쓰지 않음');
  const scans = w.calls.filter(c => c.method === 'GET' && c.url.includes('/rest/v1/app_news_articles')).map(c => new URL(c.url).searchParams);
  assert.ok(scans.length >= 1);
  for (const q of scans) {
    assert.equal(q.get('lane'), 'eq.media');
    assert.equal(q.get('created_at'), `gte.${new Date(NOW - H.KEYWORD_SCAN_DAYS * 86400000).toISOString()}`);
  }
  assert.equal(w.calls.filter(c => c.method !== 'GET' && !c.url.includes('/rest/v1/rpc/') && !c.url.includes('/rest/v1/app_news_marks')).length, 0, '표시 말고는 아무것도 쓰지 않음(기사 줄을 넣거나 고치지 않음)');
  assert.equal(H.KEYWORD_SCAN_DAYS, 7);
});

test('키워드 단계: 켠 키워드가 없는 작업공간(매체만 켬)은 표시가 남은 줄만 비운다(그 작업공간 키워드가 없으니 맞추기 없음), 한 쪽이 꽉 차면 다음 쪽을 읽는다', async () => {
  const w = world({sources: [{workspace_id: WS3, source_key: 'news-khan', enabled: true}], keywords: [], sites: {}, media: [M(9, WS3, '합성 철도', ['옛말']), M(10, WS3, '합성 날씨')], newsWs: WS3});
  const out = await w.cron({step: 'keywords'});
  assert.deepEqual([out.workspaces, out.done], [1, 1]);
  const marksGets = w.calls.filter(c => c.method === 'GET' && c.url.includes('/rest/v1/app_news_marks')).map(c => new URL(c.url).searchParams);
  assert.deepEqual(marksGets.map(q => [q.get('workspace_id'), q.get('keywords'), q.get('select')]), [[`eq.${WS3}`, 'neq.{}', 'article_id,keywords']], '그 작업공간 표시 중 남은 줄만 읽음');
  assert.deepEqual(Object.values(finalKeywords(w)), [[WS3, []]]);
  assert.equal(markPosts(w).length, 0, '새 표시 없음');
  // 쪽 나누기: KEYWORD_SCAN_PAGE줄이 꽉 차면 다음 쪽(offset)을 읽는다.
  const many = Array.from({length: H.KEYWORD_SCAN_PAGE + 3}, (_, i) => M(100 + i, WS1, `합성 ${i}`));
  const p = world({sources: [], keywords: [{workspace_id: WS1, word: '철도'}], sites: {}, media: many});
  const pout = await p.cron({step: 'keywords'});
  assert.equal(pout.scanned, H.KEYWORD_SCAN_PAGE + 3);
  assert.deepEqual(p.calls.filter(c => c.method === 'GET' && c.url.includes('/rest/v1/app_news_articles')).map(c => new URL(c.url).searchParams.get('offset')), ['0', String(H.KEYWORD_SCAN_PAGE)]);
  assert.equal(pout.done, 0);
});

test('키워드 낱말 고르기: 작업공간마다 먼저 넣은 30개까지·같은 낱말 한 번, 글 한 건에는 10개까지(DB 검사)', () => {
  const rows = [...Array.from({length: 35}, (_, i) => ({workspace_id: WS1, word: `낱말${i}`})), {workspace_id: WS1, word: '낱말0'}, {workspace_id: 'bad', word: 'x'}, {workspace_id: WS2, word: 7}];
  const m = H.keywordsByWorkspace(rows);
  assert.equal(m.get(WS1).length, H.KEYWORDS_PER_WORKSPACE);
  assert.deepEqual(m.get(WS1).slice(0, 2), ['낱말0', '낱말1']);
  assert.deepEqual([...m.keys()], [WS1]);
  const words = Array.from({length: 12}, (_, i) => `w${i}`);
  assert.equal(H.keywordHits(words.join(' '), words).length, H.KEYWORDS_PER_ITEM);
  assert.equal(H.KEYWORDS_PER_ITEM, 10);
  assert.deepEqual(H.keywordHits('아무 글', []), []);
});


// ---- S57-13 덧붙임(11/11 '제목만이라도') 전수: 글 링크가 남의 매체로 가는 피드도 기사 줄은 남긴다 ---------------------
test('남의 매체 링크 피드(LabourStart): 기사 줄(제목·날짜·링크)은 남기고 글 쪽은 읽지 않는다 — https 공개 호스트 링크만', async () => {
  const s = C.newsSourceByKey('news-labourstart');
  assert.equal(s.linkOut, true);
  for (const x of C.NEWS_CATALOG) if (x.key !== 'news-labourstart') assert.equal(x.linkOut, undefined, `${x.key}: 다른 매체는 자기 호스트 글만`);
  const rss = `<rdf:RDF><channel></channel>
<item rdf:about="x"><title>Synthetic union news one</title><link>https://other.example.org/news/1?a=1&amp;b=2</link><description>Synthetic lead</description><dc:date>2026-11-08T01:00:00Z</dc:date></item>
<item><title>Synthetic union news two</title><link><![CDATA[https://second.example.net/story/2]]></link></item>
<item><title>Synthetic http item</title><link>http://plain.example.org/a</link></item>
<item><title>Synthetic inner item</title><link>https://db.internal/a</link></item>
<item><title>Synthetic number item</title><link>https://10.0.0.5/a</link></item>
</rdf:RDF>`;
  const OFF = 'b0000000-0000-4000-8000-000000000002';
  const w = world({
    sources: [{workspace_id: WS1, source_key: 'news-labourstart', enabled: true}], keywords: [],
    sites: {'https://www.labourstart.org/robots.txt': {body: ''}, [s.lists[0]]: {body: rss, type: 'application/rss+xml'}},
    unread: [{id: OFF, lane: 'media', source_key: 'news-labourstart', url: 'https://other.example.org/news/1?a=1&b=2', title: 'Synthetic union news one', app_news_article_bodies: null}],
  });
  const out = await w.cron({step: 'media', source: 'news-labourstart'});
  assert.deepEqual([out.status, out.raw, out.listed, out.inserted, out.bodies], ['ok', 5, 2, 2, 0], 'http·내부 이름·숫자 주소 링크는 여전히 빠진다');
  const rows = posted(w);
  assert.deepEqual(rows.map(r => [r.lane, r.source_key, r.publisher, r.title, r.url, r.lang]), [
    ['media', 'news-labourstart', 'LabourStart(아시아)', 'Synthetic union news one', 'https://other.example.org/news/1?a=1&b=2', 'en'],
    ['media', 'news-labourstart', 'LabourStart(아시아)', 'Synthetic union news two', 'https://second.example.net/story/2', 'en'],
  ]);
  assert.ok(rows[0].published_at);
  // 읽은 주소는 카탈로그 호스트뿐 — 남의 매체는 요청하지 않는다.
  assert.deepEqual([...new Set(outside(w).map(c => new URL(c.url).hostname))], ['www.labourstart.org']);
  // 본문 줄: '못 읽음(off_host)'(요청 없음). 기사 줄 상태는 그대로(제목·매체·날짜와 [원문]).
  const bodies = w.calls.filter(c => c.method === 'POST' && c.url.includes('/rest/v1/app_news_article_bodies')).flatMap(c => c.body);
  assert.deepEqual([bodies].flat().map(b => [b.article_id, b.state, b.reason, b.rule]), [[OFF, 'failed', 'off_host', 'news-labourstart@1']]);
  assert.equal(w.calls.filter(c => c.method === 'PATCH' && c.url.includes('/rest/v1/app_news_articles')).length, 0, '기사 줄은 고치지 않음');
  // 해석할 때만 받아 준다: 카탈로그 줄 자체의 허용 호스트는 늘지 않는다(읽는 주소 규칙 그대로).
  assert.deepEqual(C.newsSourceByKey('news-labourstart').hosts, ['www.labourstart.org', 'labourstart.org']);
  assert.equal(O.allowedUrl(C.newsSourceByKey('news-labourstart'), 'https://other.example.org/news/1'), null);
  assert.equal(H.parseSource(C.newsSourceByKey('news-khan'), rss), C.newsSourceByKey('news-khan'), 'linkOut이 아닌 매체는 그대로');
});

// S63-10 NEWS-언론거르기: 수집 때 거르기(news-rank.ts) — 주식·날씨 글은 넣지 않고 dropped로만 센다, 노동 글은 넣는다(글은 모두 가짜).
test('언론 거르기: 종합지 섹션 피드에서 주식·날씨·관련 없는 정치 글은 넣지 않고, 노동·사회 글만 넣는다', async () => {
  const s = C.newsSourceByKey('news-khan');
  const soc = rssOf([rItem('합성 철도 파업 기사', 'https://www.khan.co.kr/article/1'), rItem('[날씨] 합성 내일 비', 'https://www.khan.co.kr/article/2'), rItem('합성 동네 화재', 'https://www.khan.co.kr/article/3')]);
  const eco = rssOf([rItem('[특징주] 합성전자 상한가', 'https://www.khan.co.kr/article/4')]);
  const pol = rssOf([rItem('합성 여야 회동 결렬', 'https://www.khan.co.kr/article/5')]);
  const w = world({sources: [{workspace_id: WS1, source_key: 'news-khan', enabled: true}], keywords: [],
    sites: {'https://www.khan.co.kr/robots.txt': {status: 404, body: ''}, [s.lists[0]]: {body: soc, type: 'application/xml'}, [s.lists[1]]: {body: eco, type: 'application/xml'}, [s.lists[2]]: {body: pol, type: 'application/xml'}}});
  const out = await w.cron({step: 'media', source: 'news-khan'});
  assert.deepEqual([out.status, out.listed, out.dropped, out.inserted], ['ok', 5, 3, 2]);
  assert.deepEqual(posted(w).map(r => r.title).sort(), ['합성 동네 화재', '합성 철도 파업 기사']);
});

// S71-70 NEWS-수집처더하기·분야: 새 두 곳(예시 매체 D·E). 글·쪽 모양은 실측 점검에서 본 꼴을 본뜬 가짜(제목·주소 번호 모두 지어냄).
const listPage = (rows, side = '') => `<html><body><nav><a href="/news/articleList.html?sc_section_code=S1N5&view_type=sm">문화</a></nav>
<section id="section-list"><ul class="type1">${rows.map(([id, title]) => `<li><a href="/news/articleView.html?idxno=${id}" class="thumb"><img src="/x.jpg" alt=""></a>
<h4 class="titles"><a href="/news/articleView.html?idxno=${id}">${title}</a></h4><span class="byline"><em>가짜기자</em><em>2026.11.08 10:00</em></span></li>`).join('')}</ul></section>${side}</body></html>`;

test('news-mediatoday(분야 목록 쪽): 피드(/rss/)는 robots 금지 그대로 읽지 않고, 허용된 분야 목록 쪽 네 곳만 읽어 분야별로 받는다', async () => {
  const s = C.newsSourceByKey('news-mediatoday');
  assert.equal(s.mode, 'html');
  assert.deepEqual(s.sections, ['politics', 'economy', 'society', 'opinion']);
  assert.ok(s.lists.every(l => /^https:\/\/www\.mediatoday\.co\.kr\/news\/articleList\.html\?sc_section_code=S1N[2348]&view_type=sm$/.test(l)), '분야 목록 쪽만(피드·문화·세계·IT 없음)');
  const [pol, eco, soc, opn] = s.lists;
  const w = world({
    sources: [{workspace_id: WS1, source_key: 'news-mediatoday', enabled: true}], keywords: [],
    sites: {
      'https://www.mediatoday.co.kr/robots.txt': {body: 'User-agent: *\nDisallow: /rss/\n'},
      [pol]: {body: listPage([[101, '여야 대표 회동 결렬'], [102, '공공기관 통폐합 국회 논의']]), type: 'text/html'},
      [eco]: {body: listPage([[201, '가짜 회사 실적 발표'], [202, '가스 민영화 논란']]), type: 'text/html'},
      [soc]: {body: listPage([[301, '가짜 방송사 기자 징계'], [302, '가짜 노조 파업 돌입']]), type: 'text/html'},
      [opn]: {body: listPage([[401, '[사설] 가짜 정책의 문제']]), type: 'text/html'},
    },
  });
  const out = await w.cron({step: 'media', source: 'news-mediatoday'});
  assert.equal(out.status, 'ok');
  // 정치·경제는 관련 있는 글만(지금 규칙 그대로), 사회·칼럼·사설은 전부.
  assert.deepEqual(posted(w).map(r => [r.url, r.title, r.publisher]).sort(), [
    ['https://www.mediatoday.co.kr/news/articleView.html?idxno=102', '공공기관 통폐합 국회 논의', s.name],
    ['https://www.mediatoday.co.kr/news/articleView.html?idxno=202', '가스 민영화 논란', s.name],
    ['https://www.mediatoday.co.kr/news/articleView.html?idxno=301', '가짜 방송사 기자 징계', s.name],
    ['https://www.mediatoday.co.kr/news/articleView.html?idxno=302', '가짜 노조 파업 돌입', s.name],
    ['https://www.mediatoday.co.kr/news/articleView.html?idxno=401', '[사설] 가짜 정책의 문제', s.name],
  ].sort());
  const urls = [...new Set(outside(w).map(c => c.url))];
  assert.deepEqual(urls.sort(), ['https://www.mediatoday.co.kr/robots.txt', ...s.lists].sort(), '읽은 주소는 robots.txt와 분야 목록 쪽 넷뿐(글 쪽·피드·문화 목록은 안 읽음)');
  // robots가 목록 쪽까지 막으면 읽지 않는다(우회 없음).
  const w2 = world({sources: [{workspace_id: WS1, source_key: 'news-mediatoday', enabled: true}], keywords: [],
    sites: {'https://www.mediatoday.co.kr/robots.txt': {body: 'User-agent: *\nDisallow: /rss/\nDisallow: /news/articleList.html\n'}, [pol]: {body: listPage([[101, '가짜 노조 파업']]), type: 'text/html'}}});
  const out2 = await w2.cron({step: 'media', source: 'news-mediatoday'});
  assert.equal(out2.inserted, 0);
  assert.ok(!outside(w2).some(c => s.lists.includes(c.url)), '막힌 목록 쪽은 요청하지 않음');
});

test('news-newscham(노동·사회운동 전문 매체): 자기 피드 하나, 분야 상관없이 전부 받는다', async () => {
  const s = C.newsSourceByKey('news-newscham');
  assert.deepEqual([s.mode, s.lists, s.hosts, s.beat, s.take, s.on, s.extract, s.region], ['rss', ['https://newscham.net/feed/'], ['newscham.net'], 'labor', 'all', true, false, 'domestic']);
  const feed = rssOf([rItem('가짜 공장 노동자 집회', 'https://newscham.net/123451/'), rItem('가짜 영화제 개막', 'https://newscham.net/123452/'),
    rItem('남의 매체 글', 'https://other.example.org/1')]);
  const w = world({sources: [{workspace_id: WS1, source_key: 'news-newscham', enabled: true}], keywords: [],
    sites: {'https://newscham.net/robots.txt': {body: 'User-agent: *\nDisallow: /wp/wp-admin/\nAllow: /wp/wp-admin/admin-ajax.php\n'}, [s.lists[0]]: {body: feed, type: 'application/rss+xml'}}});
  const out = await w.cron({step: 'media', source: 'news-newscham'});
  assert.deepEqual([out.status, out.raw, out.listed, out.inserted], ['ok', 3, 2, 2]);
  assert.deepEqual(posted(w).map(r => r.title).sort(), ['가짜 공장 노동자 집회', '가짜 영화제 개막'].sort());
});

test('분야 거르기(섞인 피드): 국제·생활·연예·스포츠 주소 글은 받지 않고, 사회·정치(관련 있음)는 받는다', async () => {
  const s = C.newsSourceByKey('news-mt');
  const feed = rssOf([
    rItem('가짜 동네 화재', 'https://www.mt.co.kr/society/2026/11/08/2026110800001'),
    rItem('공공기관 통폐합 논의', 'https://www.mt.co.kr/politics/2026/11/08/2026110800002'),
    rItem('가짜 나라 선거', 'https://www.mt.co.kr/world/2026/11/08/2026110800003'),
    rItem('가짜 요리법', 'https://www.mt.co.kr/living/2026/11/08/2026110800004'),
    rItem('가짜 배우 결혼', 'https://www.mt.co.kr/entertainment/2026/11/08/2026110800005'),
    rItem('가짜 구단 우승', 'https://www.mt.co.kr/sports/2026/11/08/2026110800006'),
  ]);
  const w = world({sources: [{workspace_id: WS1, source_key: 'news-mt', enabled: true}], keywords: [],
    sites: {'https://rss.mt.co.kr/robots.txt': {body: ''}, [s.lists[0]]: {body: feed, type: 'application/xml'}}});
  const out = await w.cron({step: 'media', source: 'news-mt'});
  assert.deepEqual([out.listed, out.dropped, out.inserted], [6, 4, 2]);
  assert.deepEqual(posted(w).map(r => r.title).sort(), ['가짜 동네 화재', '공공기관 통폐합 논의'].sort());
});

// 나가는 데이터 10(요청 #4954): 매체 일 한 번에 news- 줄 읽기는 한 번(고치기 전: 켠 줄 한 번 + 전체 한 번 = 두 번). 켬·끔 판단은 그대로.
test('매체 단계 한 번의 부름: 매체 켬 줄(app_outside_sources) 읽기는 한 번뿐이고, 끈 줄·기본 켬 판단은 전과 같다', async () => {
  const w = world({sources: [{workspace_id: WS1, source_key: 'news-khan', enabled: true}, {workspace_id: WS1, source_key: 'news-hani', enabled: false}], keywords: [], sites: {}});
  await w.cron({step: 'media', source: 'news-khan'});
  const reads = w.calls.filter(c => c.method === 'GET' && c.url.includes('/rest/v1/app_outside_sources')).map(c => new URL(c.url).searchParams);
  assert.equal(reads.length, 1, '고치기 전 2번');
  assert.equal(reads[0].get('select'), 'workspace_id,source_key,enabled');
  assert.equal(reads[0].get('enabled'), null, '켬·끔을 가리지 않고 한 번에 읽어 서버 함수가 가른다');
  // 끈 매체는 기본 켬이어도 읽지 않는다(no_workspace), 줄이 없는 기본 켬 매체는 켬으로 본다.
  assert.equal((await w.cron({step: 'media', source: 'news-hani'})).status, 'no_workspace');
  assert.notEqual((await w.cron({step: 'media', source: 'news-ohmynews'})).status, 'no_workspace');
});
