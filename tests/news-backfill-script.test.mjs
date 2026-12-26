// 뉴스 소급 수집 손 실행 스크립트(scripts/ops/news-backfill.mjs): 주제 묶음 계산·입력 검증·비밀값·제목 미출력. 가짜 fetch만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NEWS_CATALOG } from '../supabase/functions/_shared/news-catalog.ts';
import { TOPIC_REGIONS, topicSourceKeys, parseInput, runNewsBackfill, renderSummary, BackfillFailure } from '../scripts/ops/news-backfill.mjs';

const SECRET = 'secret-value-for-test-1234567890';
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });

test('주제 묶음 목록: 카탈로그 주제 묶음(tech·football·life·culture·history — 언론 묶음이 아닌 region) 매체만, 순서·중복 없음', () => {
  assert.deepEqual([...TOPIC_REGIONS].sort(), ['culture', 'football', 'history', 'life', 'tech']);
  const keys = topicSourceKeys();
  const expected = NEWS_CATALOG.filter(s => TOPIC_REGIONS.includes(s.region)).map(s => s.key);
  assert.deepEqual(keys, expected);
  assert.equal(keys.length, 71);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(!keys.includes('news-hani'));
});

test('입력 검증: 매체 키 하나 또는 topic-all, days 기본 30·1~35 정수', () => {
  assert.deepEqual(parseInput({ source: 'news-geeknews', days: '' }), { sources: ['news-geeknews'], days: 30 });
  assert.deepEqual(parseInput({ source: 'news-geeknews', days: '7' }), { sources: ['news-geeknews'], days: 7 });
  assert.equal(parseInput({ source: 'topic-all', days: '35' }).sources.length, 71);
  for (const bad of ['0', '36', '-1', '1.5', 'abc', '7 ', '１0']) {
    assert.throws(() => parseInput({ source: 'news-geeknews', days: bad }), BackfillFailure, bad);
  }
  for (const bad of ['', undefined, 'News-Hani', 'news-', 'hani', 'news-x y', 'news-a,news-b', 'news-' + 'a'.repeat(40), 'news-nonexistent-zzz']) {
    assert.throws(() => parseInput({ source: bad, days: '30' }), BackfillFailure, String(bad));
  }
});

test('매체 한 곳씩 순서대로 backfill 호출, 한 곳이 실패해도 다음으로 계속', async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    const u = new URL(url);
    assert.equal(u.searchParams.get('action'), 'backfill');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers['x-news-feed-cron-secret'], SECRET);
    assert.ok(!url.includes(SECRET));
    const b = JSON.parse(init.body);
    assert.deepEqual(Object.keys(b).sort(), ['days', 'source']);
    calls.push(b.source);
    if (b.source === 'b') return reply({ ok: false, error: 'SERVER_ERROR' }, 500);
    if (b.source === 'c') throw new Error('network');
    return reply({ ok: true, inserted: 7, dropped: 2, listed: 9, status: 'ok' });
  };
  const t = await runNewsBackfill({ secret: SECRET, sources: ['a', 'b', 'c', 'd'], days: 30, fetcher, sleep: async () => {}, retryDelayMs: 0 });
  assert.deepEqual(calls.filter((s, i) => calls.indexOf(s) === i), ['a', 'b', 'c', 'd']);
  assert.deepEqual(t.results.map(r => [r.name, r.status]), [['a', 'ok'], ['b', 'call_failed'], ['c', 'call_failed'], ['d', 'ok']]);
  assert.equal(t.results[0].inserted, 7);
  assert.equal(t.results[0].skipped, 2);
});

test('비밀값 불일치(401)는 바로 멈추고, 비밀값이 없으면 시작 전에 실패', async () => {
  let n = 0;
  const fetcher = async () => { n++; return reply({ ok: false }, 401); };
  await assert.rejects(runNewsBackfill({ secret: SECRET, sources: ['a', 'b'], days: 5, fetcher, sleep: async () => {} }), e => e instanceof BackfillFailure && !e.message.includes(SECRET));
  assert.equal(n, 1);
  for (const s of ['', '  ', undefined]) {
    await assert.rejects(runNewsBackfill({ secret: s, sources: ['a'], days: 5, fetcher }), BackfillFailure);
  }
  assert.equal(n, 1);
});

test('응답의 기사 제목·본문은 받아도 결과에 담지 않고, 요약 표에는 건수만', async () => {
  const fetcher = async () => reply({ ok: true, inserted: 3, dropped: 1, listed: 4, status: 'ok', title: 'SECRET-TITLE-XYZ', items: [{ title: 'SECRET-TITLE-XYZ' }] });
  const t = await runNewsBackfill({ secret: SECRET, sources: ['news-geeknews'], days: 30, fetcher, sleep: async () => {} });
  const md = renderSummary(t.results, 30);
  assert.ok(!JSON.stringify(t).includes('SECRET-TITLE'));
  assert.ok(!md.includes('SECRET-TITLE') && !md.includes(SECRET));
  assert.match(md, /\| news-geeknews \| ok \| 3 \| 1 \| - \|/);
  assert.match(md, /합계/);
});

test('오류 응답의 단계 코드만 표에 적고 그 밖 글자는 버린다', async () => {
  const fetcher = async () => reply({ ok: false, error: 'bad text with SECRET-TITLE', detail: 'SECRET-TITLE' }, 500);
  const t = await runNewsBackfill({ secret: SECRET, sources: ['a'], days: 3, fetcher, sleep: async () => {}, retryDelayMs: 0 });
  assert.ok(!JSON.stringify(t).includes('SECRET-TITLE'));
  assert.ok(!renderSummary(t.results, 3).includes('SECRET-TITLE'));
});

test('workflow: 손 실행만·읽기 권한만·concurrency 하나·비밀값은 env로만·고정 SHA', () => {
  const y = readFileSync(new URL('../.github/workflows/news-backfill.yml', import.meta.url), 'utf8');
  const feed = readFileSync(new URL('../.github/workflows/news-feed.yml', import.meta.url), 'utf8');
  assert.match(y, /^on:\n  workflow_dispatch:/m);
  assert.ok(!/\n  (schedule|push|pull_request)/.test(y));
  assert.match(y, /permissions:\n  contents: read/);
  assert.match(y, /concurrency:\n  group: news-backfill\n  cancel-in-progress: false/);
  assert.match(y, /NEWS_FEED_CRON_SECRET: \$\{\{ secrets\.NEWS_FEED_CRON_SECRET \}\}/);
  assert.ok(!/run:[^\n]*secrets\./.test(y));
  assert.ok(!/run:[^\n]*(inputs\.|github\.event)/.test(y), '입력은 env로만 받는다');
  for (const m of feed.matchAll(/uses: (\S+@[0-9a-f]{40})/g)) assert.ok(y.includes(m[1]), m[1]);
  assert.ok(!/uses: \S+@(?![0-9a-f]{40}\b)\S+/.test(y));
  assert.match(readFileSync(new URL('../scripts/ops/news-backfill.mjs', import.meta.url), 'utf8'), /GITHUB_STEP_SUMMARY/);
});
