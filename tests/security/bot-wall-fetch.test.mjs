// 저장한 글 봇 확인 쪽(함수): 원문을 가져오는 길마다 '사람인지 확인 중' 안내 쪽을 본문·제목으로 저장하지 않고 기존 '못 가져옴'(bot_check·no_body)으로 끝낸다.
// 확인을 풀거나 돌아가지 않는다(요청은 글 쪽 한 번). 진짜 글은 그대로 읽힌다. 네트워크 없음 — 글·주소는 지어낸 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANUBIS, ANUBIS_TEXT, ABOUT_ANUBIS, JS_SHELL, SHORT_REAL } from '../fixtures/bot-wall-pages.mjs';

const P = await import('../../supabase/functions/news-feed/page.ts');
const NH = await import('../../supabase/functions/news-feed/handler.ts');
const OH = await import('../../supabase/functions/outside-feed/handler.ts');
const IH = await import('../../supabase/functions/note-import/handler.ts');
const F = await import('../../supabase/functions/_shared/feed-fetch.ts');
const PT = await import('../../supabase/functions/_shared/page-title.ts');
const B = await import('../../supabase/functions/_shared/now-detail-build.ts');
const OC = await import('../../supabase/functions/_shared/outside-catalog.ts');
const NOW = Date.parse('2026-12-31T04:00:00Z'), URL0 = 'https://news.example.org/a/1';
const got = (text, url = URL0) => ({ ok: true, text, url, contentType: 'text/html; charset=utf-8' });

test('저장한 글·노트 주소로 가져오기(note-import): 안내 쪽은 제목·본문 없이 bot_check, 그 안내를 다룬 기사는 본문', () => {
  const r = IH.buildResult(got(ANUBIS), NOW);
  assert.deepEqual([r.state, r.reason, r.title, r.blocks.length], ['failed', 'bot_check', null, 0]);
  const ok = IH.buildResult(got(ABOUT_ANUBIS), NOW);
  assert.equal(ok.state, 'ok'); assert.match(ok.blocks.map(b => b.text).join(' '), /Proof-of-Work/);
  const js = IH.buildResult(got(JS_SHELL), NOW);
  assert.deepEqual([js.state, js.reason, js.blocks.length], ['failed', 'no_body', 0]);
  const consent = IH.buildResult(got(ABOUT_ANUBIS, 'https://consent.example.org/m'), NOW);
  assert.deepEqual([consent.state, consent.reason, consent.title], ['failed', 'no_body', null]);
  assert.equal(IH.failReason('bot_check', { shape: false, private: false, unresolved: false, unavailable: false }, false), 'bot_check');
});

test('읽을 거리 뉴스(readArticlePage): 안내 쪽·로그인 화면·껍데기의 글을 본문으로 뽑지 않는다', () => {
  const bot = P.readArticlePage(ANUBIS, NOW);
  assert.deepEqual([bot.state, bot.title, bot.body, bot.blocks.reason], ['bot_check', null, null, 'bot_check']);
  const js = P.readArticlePage(JS_SHELL.replace('</head>', '<meta property="og:description" content="지어낸 소개 글"></head>'), NOW);
  assert.deepEqual([js.body_kind, js.body, js.blocks.state], ['lead', '지어낸 소개 글', 'lead']);
  const login = P.readArticlePage('<html><head><title>로그인</title></head><body><form><input type="password"></form></body></html>', NOW, { key: 'open', rule: { version: 1 }, base: URL0 });
  assert.deepEqual([login.wall, login.title, login.blocks.state], ['login', null, 'failed']);
  assert.equal(P.readArticlePage(ABOUT_ANUBIS, NOW).body_kind, 'full');
});

test('사회운동 글(postBody)·제목만 읽기(peekTitle): 안내 쪽은 실패·제목 없음, 다룬 기사는 읽힌다', async () => {
  const src = OC.sourceByKey('ws'), it = { url: URL0, title: '지어낸 글', kind: 'article', published_at: null, author: null, summary: null, content: null };
  assert.equal(OH.postBody(src, it, got(ANUBIS)).reason, 'bot_check');
  assert.equal(OH.postBody(src, it, got(JS_SHELL)).state, 'failed');
  assert.equal(OH.postBody(src, it, got(ABOUT_ANUBIS)).state, 'ok');
  assert.deepEqual(await PT.peekTitleWhy({ get: async () => got(ANUBIS) }, URL0), { peek: null, why: 'bot_check' });
  assert.equal((await PT.peekTitleWhy({ get: async () => got(ABOUT_ANUBIS) }, URL0)).why, 'ok');
});

test('공용 읽기: 머리말로 확인 화면이라고 밝힌 답(403이든 200이든)은 bot_check 한 번으로 끝 — 되풀이·다른 이름 없음', async () => {
  for (const status of [200, 403, 503]) {
    const seen = [];
    const doFetch = async (url, init) => { seen.push(init.headers['User-Agent']); return new Response('<html>x</html>', { status, headers: { 'content-type': 'text/html', 'cf-mitigated': 'challenge' } }); };
    const r = F.makeFeedReader({ doFetch, sleep: async () => {}, log: () => {}, userAgent: NH.USER_AGENT, robotsAgent: 'x', gapMs: 0, skipRobots: true, allow: u => new URL(u) });
    assert.deepEqual(await r.get(URL0, F.ACCEPT_HTML), { ok: false, code: 'bot_check' });
    assert.deepEqual(seen, [NH.USER_AGENT]);
    const o = OH.makeReader(doFetch, async () => {}, () => {});
    assert.deepEqual(await o.get(OC.sourceByKey('ws'), 'https://ws.or.kr/article/1', false, { skipRobots: true }), { ok: false, code: 'bot_check' });
  }
});

test('AI 요약 재료(ai-assist): 저장된 안내 글은 재료가 아니다', async () => {
  const id = 'c0000000-0000-4000-8000-000000000001';
  const load = text => B.loadItem({ fail: (s, c) => new Error(c), log: () => {}, rest: async p => p.startsWith('app_news_article_bodies') ? [{ state: 'ok', blocks: [{ t: 'p', text }], extracted_at: null }]
    : [{ id, lane: 'channel', url: URL0, title: '글', lang: 'ko', body: text }] }, { type: 'news', id });
  assert.equal((await load(ANUBIS_TEXT)).body, '');
  assert.match((await load('진짜 본문이다. 지어낸 이야기다.')).body, /진짜 본문/);
});

// ---- 이미 안내 글이 저장된 글의 [원문 다시 가져오기] ----
const SB = 'https://synthetic.supabase.test', WS = 'a0000000-0000-4000-8000-000000000001', USER = 'b0000000-0000-4000-8000-000000000001', JWT = 'synthetic.user.jwt-owner-0001';
const AID = 'c0000000-0000-4000-8000-000000000501';
function world(make, { article, stored, site }) {
  const calls = { site: [], writes: [] };
  const res = (v, s = 200) => new Response(v === null ? null : JSON.stringify(v), { status: s, headers: { 'content-type': 'application/json' } });
  const doFetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET';
    if (u.origin !== SB) { calls.site.push(u.href); if (site === null) return new Response('', { status: 503 }); return new Response(site, { status: 200, headers: { 'content-type': 'text/html' } }); }
    if (u.pathname === '/auth/v1/user') return res({ id: USER });
    const p = u.pathname.replace('/rest/v1/', '');
    if (method !== 'GET' && !p.startsWith('rpc/')) { calls.writes.push({ method, p, q: decodeURIComponent(u.search), body: JSON.parse(init.body ?? 'null'), prefer: init.headers?.Prefer }); return res(null, 201); }
    if (p === 'rpc/app_operator_feature_workspace') return res(WS);
    if (p === 'app_workspace_members') return res([{ workspace_id: WS }]);
    if (p === 'app_outside_articles' || p === 'app_news_articles') return res([article]);
    if (p.endsWith('_bodies')) return res([stored]);
    return res([]);
  };
  const env = k => ({ SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon' })[k];
  const h = make({ env, resolve: async () => ['93.184.216.34'], fetch: doFetch, now: () => NOW, sleep: async () => {}, log: () => {} });
  return { calls, call: async (fn, action, b) => (await h(new Request(`${SB}/functions/v1/${fn}?action=${action}`, { method: 'POST', headers: { authorization: `Bearer ${JWT}`, 'content-type': 'application/json' }, body: JSON.stringify(b) }))).json() };
}
const stored = { state: 'ok', reason: null, rule: 'open@1', chars: [...ANUBIS_TEXT].length, updated_at: '2026-12-29T00:00:00Z', blocks: [{ t: 'p', text: ANUBIS_TEXT }] };

// 실패한 다시 가져오기가 하지 않아야 할 것: 저장된 기사·본문 줄에 쓰기(하루 횟수 줄만 예외).
const noBodyWrite = w => assert.deepEqual(w.calls.writes.filter(c => /article/.test(c.p)), []);

test('본문 지킴(서버): 다시 가져오기가 어떤 까닭으로 실패해도 저장된 글에 아무것도 쓰지 않는다 — 안내 글로 판정된 줄도, 진짜 글도', async () => {
  const news = { id: AID, url: URL0, url_key: 'k', origin: 'user', lane: 'channel', title: '지어낸 글', title_ko: null, lang: 'ko', publisher: null, published_at: null, state: 'ok', fetched_at: '2026-12-29T00:00:00Z', summary: null, body_kind: 'full', manual_at: null };
  const outside = { id: AID, url: 'https://ws.or.kr/article/1', source_key: 'ws', title: '지어낸 글', lang: 'ko' };
  const lead = '<html><head><meta property="og:description" content="소개 한 줄"></head><body></body></html>';
  for (const site of [ANUBIS, JS_SHELL, lead, '<html><body></body></html>', null]) for (const text of [ANUBIS_TEXT, SHORT_REAL[0]]) {
    const row = { ...stored, chars: [...text].length, blocks: [{ t: 'p', text }] };
    const n = world(NH.createNewsFeedHandler, { article: { ...news, body: text }, stored: row, site });
    assert.equal((await n.call('news-feed', 'open', { id: AID, again: true })).status, 'same'); noBodyWrite(n); assert.equal(n.calls.site.length, 1);
    const o = world(OH.createOutsideFeedHandler, { article: outside, stored: row, site });
    assert.equal((await o.call('outside-feed', 'reread', { id: AID, again: true })).status, 'same'); noBodyWrite(o); assert.equal(o.calls.site.length, 1);
  }
});

test('다시 가져오기(뉴스 open): 저장된 안내 글은 못 읽은 글로 보고 다시 읽어 제목·본문을 바꾼다. 진짜 글은 다시 읽지 않는다', async () => {
  const article = { id: AID, url: URL0, url_key: 'k', origin: 'user', lane: 'channel', title: "Making sure you're not a bot!", title_ko: '안내 번역', lang: 'en', publisher: null, published_at: null, state: 'ok', fetched_at: '2026-12-29T00:00:00Z', summary: null, body: ANUBIS_TEXT, body_kind: 'full', manual_at: null };
  const w = world(NH.createNewsFeedHandler, { article, stored, site: ABOUT_ANUBIS });
  assert.equal((await w.call('news-feed', 'open', { id: AID })).status, 'ok');
  assert.deepEqual(w.calls.site, [URL0]);
  const art = w.calls.writes.find(c => c.p === 'app_news_articles').body;
  assert.match(art.title, /화면이 뜨는 까닭/); assert.equal(art.title_ko, null); assert.equal(art.body_kind, 'full');
  assert.ok(w.calls.writes.some(c => c.p === 'app_news_article_bodies' && c.body.state === 'ok' && /merge-duplicates/.test(c.prefer)));
  const still = world(NH.createNewsFeedHandler, { article, stored, site: ANUBIS });
  assert.equal((await still.call('news-feed', 'open', { id: AID })).status, 'same');
  noBodyWrite(still);
  const real = world(NH.createNewsFeedHandler, { article: { ...article, title: '진짜 글', body: '진짜 본문이다.' }, stored, site: ABOUT_ANUBIS });
  assert.equal((await real.call('news-feed', 'open', { id: AID })).status, 'stored'); assert.equal(real.calls.site.length, 0);
});

test('다시 가져오기(사회운동 reread): 저장된 안내 글은 다시 읽고, 진짜 글은 그대로', async () => {
  const article = { id: AID, url: 'https://ws.or.kr/article/1', source_key: 'ws', title: '지어낸 글', lang: 'ko' };
  const w = world(OH.createOutsideFeedHandler, { article, stored, site: ABOUT_ANUBIS });
  assert.equal((await w.call('outside-feed', 'reread', { id: AID })).status, 'ok');
  assert.ok(w.calls.writes.some(c => c.p === 'app_outside_article_bodies' && c.body.state === 'ok'));
  const real = world(OH.createOutsideFeedHandler, { article, stored: { ...stored, blocks: [{ t: 'p', text: '진짜 글이다.' }] }, site: ABOUT_ANUBIS });
  assert.equal((await real.call('outside-feed', 'reread', { id: AID })).status, 'stored'); assert.equal(real.calls.site.length, 0);
});
