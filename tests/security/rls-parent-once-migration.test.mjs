// 딸린 표·기사 읽기 확인을 질의마다 한 번만(20270101050000_rls_parent_once)의 정적 검사와, 줄마다 도우미를 부르는 읽기 조건이 새로 늘지 않게 지키는 목록.
// DB·production 없음. 저장소 migration 전체를 순서대로 읽어 마지막 정책 정의를 계산한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {finalPolicies, NOT_IN_PRODUCTION, statements} from './helpers/final-policies.mjs';

const VERSION = '20270101050000', NAME = 'rls_parent_once', BASE = `${VERSION}_${NAME}`;
const sql = readFileSync(`supabase/migrations/${BASE}.sql`, 'utf8'), doc = x => readFileSync(`docs/${BASE}.${x}`, 'utf8');
const before = finalPolicies({before: VERSION}), done = finalPolicies({before: '20270101050001'});
const flat = s => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').trim();
// USING에서 '(select 함수())'로 감싸지 않고 부르는 도우미 = 줄마다 묻는다.
const unwrapped = using => [...(using ?? '').replace(/\(select private\.app_\w+\([^()]*\)\)/g, '').matchAll(/private\.(app_\w+)\(/g)].map(m => m[1]);
const once = using => using
  .replace(/private\.app_is_owner_(organization|document)\((\w+)\)/g, '$2 in (select private.app_my_owner_$1s())')
  .replace(/private\.(app_news_(?:scrap_)?reader_ok)\(\)/g, '(select private.$1())');
// 아직 줄마다 부르는 곳(이번에 안 바꾼 까닭). 여기에 없는 것이 새로 생기면 실패한다: 새 정책은 한 번만 묻기로 쓴다.
const LEFT = {
  // 한 건씩만 읽거나(자료 조각) 앱이 읽지 않는 표: 목록을 통째로 만드는 값이 더 들 수 있다.
  'app_document_chunks.task12a_owner_all': 'app_is_owner_document', 'app_ai_messages.task12a_owner_all': 'app_is_owner_conversation',
  'app_event_attendees.task12a_owner_all': 'app_is_owner_event', 'app_event_comments.task12a_owner_all': 'app_is_owner_event',
  'app_event_photos.task12a_owner_all': 'app_is_owner_event', 'app_event_suborganizations.task12a_owner_all': 'app_is_owner_event',
  // 사람마다 몇 줄뿐인 표.
  'app_profiles.task12a_owner_all': 'app_is_owner_profile', 'app_profile_report_projects.task12a_owner_all': 'app_is_owner_profile',
  'app_profile_weekly_reports.task12a_owner_all': 'app_is_owner_profile', 'app_profile_workplaces.task12a_owner_all': 'app_is_owner_profile',
  'app_profile_workplace_statuses.task12a_owner_all': 'app_is_owner_workplace',
  // 두 칸을 함께 보는 제한 정책(칸이 비면 안 부름)과 기사마다 답이 다른 확인: 따로 떼면 같은 뜻임을 정책 하나로 보일 수 없다.
  'app_record_links.record_links_source_meeting_ws': 'app_meeting_in_workspace', 'app_meetings.app_meetings_business_area_ws': 'app_space_in_workspace',
  'app_news_articles.news_articles_reader_select': 'app_news_marked_by_me',
};

test('줄마다 도우미를 부르는 읽기 조건은 까닭을 적어 둔 것뿐이다', () => {
  const now = Object.fromEntries([...finalPolicies()].filter(([, p]) => !NOT_IN_PRODUCTION.has(p.table) && unwrapped(p.using).length).map(([k, p]) => [k, [...new Set(unwrapped(p.using))].join(',')]));
  assert.deepEqual(now, LEFT);
  assert.deepEqual(unwrapped('private.app_news_reader_ok() and x in (select private.app_my_owner_documents())'), ['app_news_reader_ok']);
});

test('12개 정책: 이름·표·명령·역할·종류·WITH CHECK 그대로, USING은 확인 부분만 바뀐다. 다른 정책은 그대로', () => {
  let changed = 0; assert.equal(done.size, before.size);
  for (const [key, old] of before) {
    if (!sql.includes(`create policy ${old.name} on public.${old.table} `)) { assert.deepEqual(done.get(key), old, key); continue; }
    changed++; assert.equal(old.roles, 'authenticated', key); assert.notEqual(once(old.using), old.using, key);
    assert.deepEqual({...done.get(key), version: ''}, {...old, version: '', using: once(old.using)}, key);
  }
  assert.equal(changed, 12);
});

test('짝 파일 5개와 조사 SQL, 승인형 계획이 받는다, 되돌리기는 원래 식 그대로', () => {
  for (const x of ['precheck.sql', 'snapshot.sql', 'postcheck.sql', 'rollback.sql', 'summary.md', 'inventory.sql']) assert.ok(existsSync(`docs/${BASE}.${x}`), x);
  const lines = doc('summary.md').trim().split('\n'); assert.equal(lines.length, 3);
  assert.match(lines[0], /^무엇이 바뀌나:/); assert.match(lines[1], /^잘못되면:/); assert.match(lines[2], /^되돌리는 법:/);
  for (const x of ['precheck', 'snapshot', 'postcheck', 'inventory']) { const s = statements(doc(`${x}.sql`)); assert.equal(s.length, 1, x); assert.match(s[0], /^select /, x); }
  const plan = prepareMigration({mode: 'apply', version: VERSION, runId: '1', root: process.cwd()});
  assert.equal(plan.policyReplacements.length, 12); assert.deepEqual(plan.targets, []);
  const back = flat(doc('rollback.sql'));
  for (const {table, name} of plan.policyReplacements) { const p = before.get(`${table}.${name}`);
    assert.ok(back.includes(`create policy ${name} on public.${table} for ${p.cmd} to authenticated using (${p.using})${p.check ? ` with check (${p.check})` : ''};`), table + name); }
});

test('정책 교체와 읽기 함수 둘 말고는 아무것도 안 한다. 새 함수는 authenticated만 실행한다', () => {
  const rest = statements(sql).map(flat).filter(s => !/^(drop|create) policy \w+ on public\.app_\w+/.test(s)).map(s => s.split(' ').slice(0, 2).join(' '));
  assert.deepEqual(rest, ['begin', 'set local', 'set local', 'do $$', 'create function', 'create function', 'revoke all', 'revoke all', 'grant execute', 'grant execute', 'do $$', 'insert into', 'commit']);
  for (const f of ['app_my_owner_organizations', 'app_my_owner_documents']) {
    assert.match(flat(sql), new RegExp(`create function private\\.${f}\\(\\) returns setof uuid language sql stable security definer set search_path = '' as`));
    assert.ok(sql.includes(`revoke all on function private.${f}() from public, anon, authenticated, service_role;`)); assert.ok(sql.includes(`grant execute on function private.${f}() to authenticated;`));
  }
  assert.doesNotMatch(statements(sql).filter(s => s.startsWith('create policy')).join('\n'), /\brtw_|\banon\b|using \(true\)/);
});
