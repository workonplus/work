// V91-MD1 READ-한국어매체: 20261208230000_news_topic_retention_more(앞 20261207120000 판 위에 주제 매체 목록만 늘림) — 정적 시험(DB 없이 돈다. DB 동작은 tests/auth-handoff/news-topic-retention-db.test.mjs).
// - 주제 묶음 목록(migration의 고정 글자) = 카탈로그에서 region이 life·culture·history·football·tech인 매체 키 전부. 카탈로그가 바뀌면 이 시험이 실패해 새 migration을 알린다.
// - 바뀐 것은 주제 매체 목록(v_topic)뿐: 이전 판(20261207120000)과 비교해 목록 말고는 한 글자도 같다.
// - 권한: anon·PUBLIC·authenticated 없음, service_role만, 짝 파일 5개·되돌리기 본문 = 이전 판 본문 해시.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {prepareMigration, toDryRun} from '../scripts/ops/db-migration-plan.mjs';
import {newsTopicKeys} from '../supabase/functions/_shared/news-catalog.ts';

const version = '20261208230000', name = 'news_topic_retention_more', stem = version + '_' + name;
const root = new URL('../', import.meta.url).pathname;
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const md5 = s => createHash('md5').update(s).digest('hex');
const migration = read('supabase/migrations/' + stem + '.sql');
const previous = read('supabase/migrations/20261207120000_news_topic_retention.sql');
const pair = Object.fromEntries(['precheck.sql', 'snapshot.sql', 'postcheck.sql', 'rollback.sql', 'summary.md'].map(k => [k, read('docs/' + stem + '.' + k)]));
const body = t => { const a = t.indexOf('$prune$') + 7; return t.slice(a, t.indexOf('$prune$', a)); };
// RC1(#3680): 주제 묶음은 카탈로그 한 곳의 규칙(언론 묶음 국내·사설·칼럼·해외가 아니면 주제)으로 고른다 — 새 카테고리를 더해도 이 검사가 놓치지 않는다.
const catalogTopicKeys = () => newsTopicKeys();
const migrationKeys = () => {
  const block = body(migration);
  const list = block.slice(block.indexOf('v_topic text[] := array['), block.indexOf('];', block.indexOf('v_topic text[] := array[')));
  return [...list.matchAll(/'(news-[a-z0-9-]+)'/g)].map(m => m[1]);
};

test('topic list in the migration is still all catalog topic sources of that time (the latest list is checked by news-topic-retention-style.test.mjs)', () => {
  const catalog = new Set(catalogTopicKeys()), fixed = migrationKeys();
  assert.equal(fixed.length, 66); assert.equal(new Set(fixed).size, 66, 'no duplicate keys');
  for (const k of fixed) { assert.match(k, /^news-[a-z0-9][a-z0-9-]{1,34}$/); assert.ok(catalog.has(k), k); }
  assert.match(pair['summary.md'], /66곳/);
});

test('function: only the topic source list grows compared with the 20261207120000 version', () => {
  const was = body(previous), now = body(migration);
  const unlist = x => x
    .replace(/  -- 주제 묶음 매체\(카탈로그[^\n]*\n/, '')
    .replace(/  v_topic text\[\] := array\[[\s\S]*?\n  \];\n/, '');
  assert.equal(unlist(now), unlist(was), '이 migration이 바꾼 것은 주제 매체 목록뿐 — 35일·72시간·남길 규칙·옛 표는 그대로');
  assert.equal((now.match(/v_cut_topic/g) || []).length, 2, '선언 1 + 공용 기사 지우기 1(옛 표는 그대로 72시간)');
  const was56 = [...was.matchAll(/'(news-[a-z0-9-]+)'/g)].map(m => m[1]), now66 = [...now.matchAll(/'(news-[a-z0-9-]+)'/g)].map(m => m[1]);
  assert.deepEqual(now66.slice(0, was56.length), was56, '앞 목록은 그대로(뒤에만 더함)');
  assert.equal(was56.length, 56); assert.equal(now66.length, 66);
  assert.match(now, /interval '35 days'/);
  assert.match(now, /interval '72 hours'/);
  assert.equal(md5(was), 'e571f2a44a2ac8010e3bec0d402e2e05');
  assert.ok(pair['postcheck.sql'].includes(md5(now)), 'postcheck의 새 본문 해시');
  assert.ok(pair['rollback.sql'].includes(md5(now)) && pair['rollback.sql'].includes(md5(was)), 'rollback의 두 해시');
  assert.ok(migration.includes("md5(prosrc) = 'e571f2a44a2ac8010e3bec0d402e2e05'"), '사전 조건: 지금 함수는 이전 판');
});

test('permissions: same signature, DEFINER, empty search_path, service_role only; no anon/PUBLIC/RLS/policy/table change; no row change at apply time', () => {
  const code = migration.replace(/--.*$/gm, '');
  assert.match(code, /create or replace function public\.app_news_prune\(p_now timestamptz, p_limit integer\)\s+returns integer\s+language plpgsql\s+security definer\s+set search_path = ''/);
  for (const r of ['public', 'anon', 'authenticated', 'service_role']) assert.match(code, new RegExp('revoke all on function public\\.app_news_prune\\(timestamptz, integer\\) from ' + r + ';'));
  assert.match(code, /grant execute on function public\.app_news_prune\(timestamptz, integer\) to service_role;/);
  assert.doesNotMatch(code, /\bto (anon|public|authenticated)\b|disable row level|enable row level|rtw_|create policy|drop policy|create table|alter table|grant [^;]* on table|create trigger/i);
  const top = code.replace(/\$\$[\s\S]*?\$\$|\$prune\$[\s\S]*?\$prune\$/g, '');
  assert.doesNotMatch(top, /\b(update|delete from|insert into) public\./i, '적용 순간에는 줄을 바꾸지 않음');
  assert.match(code, /insert into supabase_migrations\.schema_migrations \(version, name, statements\)\s+values \('20261208230000', 'news_topic_retention_more'/);
  assert.match(code, /commit;\s*$/);
  assert.doesNotMatch(pair['snapshot.sql'], /from public\./i, 'snapshot은 앱 표를 읽지 않음');
  assert.doesNotMatch(pair['precheck.sql'] + pair['postcheck.sql'], /count\(\*\)[^;\n]*from public\.|md5\([^)]*\)[^\n]*from public\./i, '사전·사후 확인에 늘 바뀌는 행 수·해시 없음');
});

test('companion files: five files, expect lines, plan accepts apply/dry-run, rollback is SQL Editor only, rollback restores the earlier function', () => {
  for (const mode of ['apply', 'dry-run']) {
    const p = prepareMigration({mode, version, runId: '1', root});
    assert.equal(p.rules, 'expanded'); assert.equal(p.flow, 'full'); assert.deepEqual([...p.targets], []);
  }
  assert.throws(() => prepareMigration({mode: 'rollback', version, runId: '1', root}));
  assert.match(toDryRun(migration), /rollback;\s*$/);
  assert.match(pair['rollback.sql'], /SQL Editor 전용/);
  const lines = pair['summary.md'].trim().split('\n');
  assert.equal(lines.length, 3);
  ['무엇이 바뀌나:', '잘못되면:', '되돌리는 법:'].forEach((p, i) => assert.ok(lines[i].startsWith(p)));
  for (const k of ['precheck.sql', 'postcheck.sql']) {
    const items = [...pair[k].matchAll(/select '([^']+)' as item|union all select '([^']+)'/g)].map(m => m[1] || m[2]);
    const expects = [...pair[k].matchAll(/^-- expect: (.+?) = (예|기록)$/gm)].map(m => m[1]);
    assert.deepEqual(items.sort(), expects.sort(), k + ': 항목마다 expect 줄');
  }
  assert.match(pair['precheck.sql'], /-- expect: new migration absent = 예/);
  const rb = pair['rollback.sql'];
  const restored = rb.slice(rb.indexOf('create or replace function public.app_news_prune'), rb.indexOf('revoke all on function'));
  assert.equal(body(restored), body(previous.slice(previous.indexOf('create or replace function public.app_news_prune'))), '되돌리기 본문 = 20261207120000 판');
  assert.match(rb, /delete from supabase_migrations\.schema_migrations where version = '20261208230000' and name = 'news_topic_retention_more';/);
});
