// 나가는 데이터 08(요청 #4954): 뉴스 낱말 단계가 실행마다 7일 기사 전부를 다시 읽지 않는다.
// 네트워크 없음. 글·작업공간은 모두 지어낸 것이다. 가짜 DB가 표마다 읽은 줄 수·바이트를 센다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const H = await import('../supabase/functions/news-feed/handler.ts');
const {matchedKeywords} = await import('../supabase/functions/_shared/news-catalog.ts');
const SB = 'https://synthetic.supabase.test', SERVICE = 'synthetic-service-role-key', SECRET = 'synthetic-news-feed-cron-secret-0123456789abc';
const WS1 = 'a0000000-0000-4000-8000-000000000001', WS2 = 'a0000000-0000-4000-8000-000000000002';
const FN = `${SB}/functions/v1/news-feed`;
// 예약 실행 셋(UTC 4·9·23시 22분). 낱말 단계는 매체 일 뒤에 돌아 조금 늦게 불린다.
const AT_FULL = Date.parse('2026-12-20T23:40:00Z'), AT_04 = Date.parse('2026-12-21T04:40:00Z'), AT_09 = Date.parse('2026-12-21T09:40:00Z');
const aid = n => `d0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const iso = ms => new Date(ms).toISOString();
const inList = v => (v ?? '').replace(/^in\.\(|\)$/g, '').split(',').filter(Boolean);

// arts: {id, lane, title, title_ko, summary, created_at, translated_at} / marks: {workspace_id, article_id, keywords, updated_at} / keywords: {workspace_id, word, updated_at}
function world({now, arts, marks = [], keywords, sources = [{workspace_id: WS1, source_key: 'news-khan'}], newsWs = WS1, clock}) {
  const read = {}, writes = [];
  const state = marks.map(m => ({...m}));
  const count = (table, rows) => { const r = read[table] ??= {requests: 0, rows: 0, bytes: 0}; r.requests++; r.rows += rows.length; r.bytes += Buffer.byteLength(JSON.stringify(rows)); return new Response(JSON.stringify(rows), {status: 200, headers: {'content-type': 'application/json'}}); };
  const doFetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method ?? 'GET', body = init.body ? JSON.parse(init.body) : undefined, q = u.searchParams;
    assert.equal(u.origin, SB, '밖으로 요청하지 않는다');
    const p = u.pathname.replace('/rest/v1/', '');
    if (p === 'rpc/app_operator_feature_workspace') return new Response(JSON.stringify(body?.p_feature === 'outside' ? newsWs : null), {status: 200});
    if (p === 'app_news_keywords' && method === 'GET') {
      const cols = q.get('select').split(',');
      return count(p, keywords.filter(k => k.enabled !== false).map(k => Object.fromEntries(cols.map(c => [c, k[c] ?? null]))));
    }
    if (p === 'app_outside_sources' && method === 'GET') return count(p, sources.map(r => ({workspace_id: r.workspace_id})));
    if (p === 'app_news_articles' && method === 'GET') {
      assert.equal(q.get('lane'), 'eq.media'); assert.equal(q.get('select'), 'id,title,title_ko,summary');
      const since = q.get('created_at').slice(4);
      let rows = arts.filter(a => a.lane === 'media' && a.created_at >= since);
      if (q.get('translated_at')) rows = rows.filter(a => a.translated_at && a.translated_at >= q.get('translated_at').slice(4));
      if (q.get('id')) { const ids = inList(q.get('id')); rows = rows.filter(a => ids.includes(a.id)); }
      rows = rows.sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id));
      const off = Number(q.get('offset') || 0), lim = Number(q.get('limit') || 1000);
      return count(p, rows.slice(off, off + lim).map(a => ({id: a.id, title: a.title, title_ko: a.title_ko ?? null, summary: a.summary ?? null})));
    }
    if (p === 'app_news_marks' && method === 'GET') {
      const ws = q.get('workspace_id').slice(3), since = q.get('updated_at')?.slice(4);
      return count(p, state.filter(m => m.workspace_id === ws && m.keywords.length && (!since || m.updated_at >= since)).map(m => ({article_id: m.article_id, keywords: m.keywords})));
    }
    if (p === 'app_news_marks' && method === 'POST') {
      for (const r of body) { const m = state.find(x => x.workspace_id === r.workspace_id && x.article_id === r.article_id); if (m) Object.assign(m, r); else state.push({...r}); writes.push([r.workspace_id, r.article_id, r.keywords]); }
      return new Response(null, {status: 201});
    }
    if (p === 'app_news_marks' && method === 'PATCH') {
      const ws = q.get('workspace_id').slice(3);
      for (const id of inList(q.get('article_id'))) { const m = state.find(x => x.workspace_id === ws && x.article_id === id); if (m) Object.assign(m, body); writes.push([ws, id, body.keywords]); }
      return new Response(null, {status: 204});
    }
    throw new Error(`뜻밖의 요청: ${method} ${p}`);
  };
  const h = H.createNewsFeedHandler({resolve: async () => ['93.184.216.34'], env: n => ({SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: SERVICE, NEWS_FEED_CRON_SECRET: SECRET})[n], fetch: doFetch, now: clock ?? (() => now), sleep: async () => {}, log: () => {}});
  const run = async () => (await h(new Request(`${FN}?action=run`, {method: 'POST', headers: {[H.CRON_HEADER]: SECRET, 'content-type': 'application/json'}, body: JSON.stringify({step: 'keywords'})}))).json();
  const kept = () => Object.fromEntries(state.filter(m => m.keywords.length).map(m => [`${m.workspace_id.slice(-1)}:${Number(m.article_id.slice(-12))}`, m.keywords]));
  return {run, read, writes, state, kept};
}
// 고치기 전 규칙(옛 runKeywordMarks)을 그대로 옮긴 견줌용: 7일 매체 기사 전부를 작업공간 낱말로 맞춘 결과.
function oldResult({now, arts, marks, words, ws}) {
  const since = iso(now - H.KEYWORD_SCAN_DAYS * 86400000);
  const state = new Map(marks.filter(m => m.workspace_id === ws).map(m => [m.article_id, [...m.keywords]]));
  const writes = [];
  for (const a of arts.filter(x => x.lane === 'media' && x.created_at >= since).sort((x, y) => y.created_at.localeCompare(x.created_at) || y.id.localeCompare(x.id))) {
    const kws = words.length ? matchedKeywords([a.title, a.title_ko, a.summary].filter(v => typeof v === 'string').join('\n'), words).slice(0, H.KEYWORDS_PER_ITEM) : [];
    const old = state.get(a.id)?.length ? state.get(a.id) : undefined;
    if (kws.length && JSON.stringify(old) !== JSON.stringify(kws)) { state.set(a.id, kws); writes.push([ws, a.id, kws]); }
    else if (!kws.length && old !== undefined) { state.set(a.id, []); writes.push([ws, a.id, []]); }
  }
  return {writes, kept: Object.fromEntries([...state].filter(([, k]) => k.length).map(([id, k]) => [`${ws.slice(-1)}:${Number(id.slice(-12))}`, k]))};
}
const sortW = w => w.map(x => JSON.stringify(x)).sort();
const A = (n, now, title, more = {}) => ({id: aid(n), lane: 'media', title, title_ko: null, summary: null, created_at: iso(now - 2 * 86400000), translated_at: null, ...more});
const K = (ws, word, updated_at, more = {}) => ({workspace_id: ws, word, updated_at, created_at: updated_at, enabled: true, ...more});
const OLD = '2026-11-01T00:00:00.000Z';

test('어느 예약 실행의 몫인지: UTC 23:22에 시작한 실행만 전부 훑는다(다음 실행 04:22 전까지), 예약 시각은 예약 SQL과 같다', () => {
  for (const [t, want] of [['23:21', false], ['23:22', true], ['23:59', true], ['00:10', true], ['04:21', true], ['04:22', false], ['04:40', false], ['09:21', false], ['09:22', false], ['15:00', false]]) {
    const day = t >= '23:00' ? '2026-12-20' : '2026-12-21';
    assert.equal(H.keywordFullScanRun(Date.parse(`${day}T${t}:00Z`)), want, t);
  }
  // 예약 시각이 바뀌면 안전망이 안 돌 수 있다: 예약 SQL의 시각 목록과 상수가 같아야 한다.
  const sql = readFileSync(new URL('../supabase/migrations/20261106070000_feed_cron_schedule.sql', import.meta.url), 'utf8');
  const m = sql.match(/cron\.schedule\('web2_feed_news', '(\d+) ([\d,]+) \* \* \*'/);
  assert.ok(m, '예약 줄을 찾는다');
  assert.equal(Number(m[1]), H.NEWS_RUN_UTC_MINUTE);
  assert.deepEqual(m[2].split(',').map(Number), [...H.NEWS_RUN_UTC_HOURS]);
  assert.ok(H.NEWS_RUN_UTC_HOURS.includes(H.KEYWORD_FULL_SCAN_UTC_HOUR), '안전망 시각이 예약 시각 가운데 하나다');
  assert.ok(H.KEYWORD_RECENT_HOURS >= 24, '하루 한 번 안전망과 겹친다');
});

test('낱말이 그대로인 실행: 기사를 한 줄도 읽지 않고 표시 줄은 창 안 것만 읽는다(고치기 전: 7일 기사 전부)', async () => {
  const now = AT_04;
  const arts = Array.from({length: 1200}, (_, i) => A(i + 1, now, i % 10 === 0 ? `합성 철도 소식 ${i}` : `합성 날씨 ${i}`, {summary: '지어낸 소개 글 '.repeat(8)}));
  const marks = arts.filter((_, i) => i % 10 === 0).map(a => ({workspace_id: WS1, article_id: a.id, keywords: ['철도'], updated_at: a.created_at}));
  // 창 밖 표시(40일 전): 읽지 않는다.
  marks.push({workspace_id: WS1, article_id: aid(9001), keywords: ['철도'], updated_at: iso(now - 40 * 86400000)});
  const w = world({now, arts, marks, keywords: [K(WS1, '철도', OLD)]});
  assert.deepEqual(await w.run(), {ok: true, step: 'keywords', workspaces: 1, scanned: 0, done: 0, deferred: 0});
  assert.equal(w.read.app_news_articles.rows, 0, '기사 읽기 0줄');
  assert.equal(w.read.app_news_articles.requests, 1, '뒤늦게 옮겨진 제목을 묻는 요청 하나뿐');
  assert.equal(w.read.app_news_marks.rows, 120, '창 안 표시 줄만');
  assert.deepEqual(w.writes, []);
});

test('낱말을 하나 더함(26시간 안): 7일 기사를 읽고 그 낱말이 든 기사에 표시가 붙는다. 다른 작업공간은 건드리지 않는다', async () => {
  const now = AT_09;
  const arts = [A(1, now, '합성 철도 소식'), A(2, now, '합성 파업 소식'), A(3, now, '합성 철도 파업'), A(4, now, '합성 날씨'), A(5, now, '합성 파업 옛 글', {created_at: iso(now - 9 * 86400000)})];
  const marks = [{workspace_id: WS1, article_id: aid(1), keywords: ['철도'], updated_at: arts[0].created_at}, {workspace_id: WS1, article_id: aid(3), keywords: ['철도'], updated_at: arts[2].created_at}];
  const keywords = [K(WS1, '철도', OLD), K(WS1, '파업', iso(now - 3 * 3600000)), K(WS2, '파업', iso(now - 3 * 3600000))];
  const w = world({now, arts, marks, keywords});
  assert.deepEqual(await w.run(), {ok: true, step: 'keywords', workspaces: 1, scanned: 4, done: 2, deferred: 0});
  assert.deepEqual(w.kept(), {'1:1': ['철도'], '1:2': ['파업'], '1:3': ['철도', '파업']});
  assert.ok(w.writes.every(x => x[0] === WS1), '키 없는 작업공간(WS2) 표시는 쓰지 않는다');
  // 옛 규칙과 저장 묶음이 같다.
  assert.deepEqual(sortW(w.writes), sortW(oldResult({now, arts, marks, words: ['철도', '파업'], ws: WS1}).writes));
  // 27시간 전에 더한 낱말은 '최근'이 아니다(그 사이 실행·안전망이 이미 맞췄다) → 기사를 읽지 않는다.
  const w2 = world({now, arts, marks, keywords: [K(WS1, '철도', OLD), K(WS1, '파업', iso(now - 27 * 3600000))]});
  assert.equal((await w2.run()).scanned, 0);
});

test('낱말을 하나 지움·끔: 그 낱말이 든 표시 줄의 기사만 읽고 표시가 빠지거나 줄어든다', async () => {
  const now = AT_04;
  const arts = [A(1, now, '합성 철도 소식'), A(2, now, '합성 파업 소식'), A(3, now, '합성 철도 파업'), A(4, now, '합성 날씨'), A(5, now, '합성 철도 둘')];
  const at = arts[0].created_at;
  const marks = [
    {workspace_id: WS1, article_id: aid(1), keywords: ['철도'], updated_at: at}, {workspace_id: WS1, article_id: aid(2), keywords: ['파업'], updated_at: at},
    {workspace_id: WS1, article_id: aid(3), keywords: ['철도', '파업'], updated_at: at}, {workspace_id: WS1, article_id: aid(5), keywords: ['철도'], updated_at: at},
    // 창 밖 기사(30일 전에 들어옴)의 표시를 어제 별표로 고친 줄: 전처럼 그대로 둔다.
    {workspace_id: WS1, article_id: aid(77), keywords: ['파업'], updated_at: iso(now - 86400000)},
  ];
  const all = [...arts, A(77, now, '합성 파업 아주 옛 글', {created_at: iso(now - 30 * 86400000)})];
  // '파업'은 끈 줄(enabled=false)이라 켠 낱말 읽기에 오지 않는다.
  const w = world({now, arts: all, marks, keywords: [K(WS1, '철도', OLD), K(WS1, '파업', iso(now - 3600000), {enabled: false})]});
  assert.deepEqual(await w.run(), {ok: true, step: 'keywords', workspaces: 1, scanned: 2, done: 2, deferred: 0});
  assert.equal(w.read.app_news_articles.rows, 2, '파업이 든 창 안 표시 줄의 기사 둘(2·3)만');
  assert.deepEqual(w.kept(), {'1:1': ['철도'], '1:3': ['철도'], '1:5': ['철도'], '1:77': ['파업']});
  assert.deepEqual(sortW(w.writes), sortW(oldResult({now, arts: all, marks, words: ['철도'], ws: WS1}).writes), '옛 규칙과 저장 묶음이 같다');
  // 낱말을 모두 지운 작업공간(매체만 켬): 남은 표시가 모두 빠진다.
  const w2 = world({now, arts: all, marks, keywords: []});
  await w2.run();
  assert.deepEqual(w2.kept(), {'1:77': ['파업']});
});

test('뒤늦게 한국어로 옮겨진 제목: 최근에 옮겨진 기사만 읽어 표시를 붙인다(전부 훑지 않음)', async () => {
  const now = AT_09;
  const arts = [A(1, now, 'Synthetic strike', {title_ko: '합성 파업 번역 제목', translated_at: iso(now - 2 * 3600000)}), A(2, now, 'Synthetic weather', {title_ko: '합성 날씨', translated_at: iso(now - 2 * 3600000)}),
    A(3, now, 'Synthetic old', {title_ko: '합성 파업 옛 번역', translated_at: iso(now - 40 * 3600000)}), A(4, now, '합성 파업 아님 날씨')];
  const w = world({now, arts, marks: [], keywords: [K(WS1, '파업', OLD)]});
  assert.deepEqual(await w.run(), {ok: true, step: 'keywords', workspaces: 1, scanned: 2, done: 1, deferred: 0});
  assert.deepEqual(w.kept(), {'1:1': ['파업']});
});

test('안전망 시각의 실행: 낱말이 그대로여도 전처럼 전부 훑고, 옛 규칙과 저장 묶음·남는 표시가 같다', async () => {
  const now = AT_FULL;
  const titles = ['합성 철도 소식', '합성 파업 소식', '합성 철도 파업', '합성 날씨', '합성 버스'];
  const arts = Array.from({length: 1100}, (_, i) => A(i + 1, now, `${titles[i % 5]} ${i}`, {created_at: iso(now - (i % 9) * 86400000 - i * 1000), summary: i % 7 === 0 ? '소개에 철도' : null}));
  const marks = arts.filter((_, i) => i % 3 === 0).map((a, i) => ({workspace_id: WS1, article_id: a.id, keywords: [['철도'], ['옛말'], ['파업', '철도']][i % 3], updated_at: a.created_at}));
  const input = {now, arts, marks, words: ['철도', '파업'], ws: WS1};
  const w = world({now, arts, marks, keywords: [K(WS1, '철도', OLD), K(WS1, '파업', OLD)]});
  const out = await w.run();
  const want = oldResult(input);
  assert.equal(out.scanned, arts.filter(a => a.created_at >= iso(now - 7 * 86400000)).length, '7일 기사 전부');
  assert.ok(want.writes.length > 100, '견줄 것이 충분하다');
  assert.equal(out.done, want.writes.length);
  assert.deepEqual(sortW(w.writes), sortW(want.writes));
  assert.deepEqual(w.kept(), want.kept);
});

test('시간 예산을 넘기면 전처럼 미룬다(deferred), 아무것도 쓰지 않는다', async () => {
  let t = AT_FULL;
  const arts = Array.from({length: 600}, (_, i) => A(i + 1, AT_FULL, `합성 철도 ${i}`));
  // 시계가 부를 때마다 60초씩 간다: 첫 쪽을 읽은 뒤 예산(100초)을 넘는다.
  const w = world({now: AT_FULL, arts, keywords: [K(WS1, '철도', OLD)], clock: () => (t += 60000)});
  const out = await w.run();
  assert.ok(out.deferred >= 1);
  assert.deepEqual(w.writes, []);
});

test('잰 값(가짜 자료: 7일 3,500건·표시 350줄): 한 번의 읽기와 하루(3회) 읽기 — 전/후', async () => {
  const sum = '지어낸 소개 글입니다. 실제 기사와 관계없습니다. '.repeat(6); // 약 160자(한글) ≈ 450바이트
  const mk = now => {
    const arts = Array.from({length: 3500}, (_, i) => A(i + 1, now, i % 10 === 0 ? `지어낸 철도 기사 제목 ${i}` : `지어낸 다른 기사 제목 ${i}`, {created_at: iso(now - (i % 7) * 86400000 - i * 1000 - 3600000), summary: sum}));
    return {now, arts, marks: arts.filter((_, i) => i % 10 === 0).map(a => ({workspace_id: WS1, article_id: a.id, keywords: ['철도'], updated_at: a.created_at})), keywords: [K(WS1, '철도', OLD)]};
  };
  const tot = r => Object.values(r).reduce((s, x) => ({requests: s.requests + x.requests, rows: s.rows + x.rows, bytes: s.bytes + x.bytes}), {requests: 0, rows: 0, bytes: 0});
  const full = world(mk(AT_FULL)); await full.run();
  const idle = world(mk(AT_04)); await idle.run();
  const a = tot(full.read), b = tot(idle.read);
  // 고치기 전: 실행 셋 모두 '전부 훑기'(표시 줄은 기간 없이). 고친 뒤: 하루 한 번만 전부, 둘은 건너뜀.
  console.log(`# [재기] 전부 훑는 실행 1회: 요청 ${a.requests}·줄 ${a.rows}·${(a.bytes / 1024).toFixed(0)}KB / 건너뛴 실행 1회: 요청 ${b.requests}·줄 ${b.rows}·${(b.bytes / 1024).toFixed(0)}KB`);
  console.log(`# [재기] 하루(3회): 전 ${(3 * a.bytes / 1048576).toFixed(2)}MB·${3 * a.rows}줄 → 후 ${((a.bytes + 2 * b.bytes) / 1048576).toFixed(2)}MB·${a.rows + 2 * b.rows}줄`);
  assert.equal(full.read.app_news_articles.rows, 3500);
  assert.equal(idle.read.app_news_articles.rows, 0);
  assert.ok(b.bytes * 20 < a.bytes, '건너뛴 실행은 전부 훑는 실행의 1/20 아래');
});
