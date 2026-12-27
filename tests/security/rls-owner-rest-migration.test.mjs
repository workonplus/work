// 남은 표의 주인·기능 확인을 질의마다 한 번만(20261220070000·20261220070100)과, 앞으로 줄마다 묻는 정책이 다시 들어오지 않게 지키는 정적 검사.
// DB·production 없음. 저장소 migration 전체를 순서대로 읽어 마지막 정책 정의를 계산한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';
import {asksEveryRow, finalPolicies, NOT_IN_PRODUCTION, statements} from './helpers/final-policies.mjs';

const FILES = [['20261220070000', 'rls_owner_once_main', 40, 30], ['20261220070100', 'rls_owner_once_rest', 169, 136]];
const before = finalPolicies({before: FILES[0][0]}), done = finalPolicies({before: '20261220070101'});
const flat = s => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ');
const OWNERS = 'any (array(select private.app_my_owner_workspaces()))', feature = f => `workspace_id = any (array(select private.app_my_feature_workspaces('${f}')))`;
// 확인 부분만 바꾼 기대 식. 함께 붙은 조건은 글자 그대로 남아야 한다.
const once = using => using
  .replace(/private\.app_is_workspace_owner\((workspace_id|id)\)/g, (_, c) => `${c} = ${OWNERS}`)
  .replace(/private\.app_workspace_has_feature\(workspace_id, '(\w+)'\)/g, (_, f) => feature(f))
  .replace(/private\.app_workspace_has_feature\(workspace_id, case (\w+) when 'call' then 'calls' (?:when 'telegram' then|(else)) 'telegram' end\)/g,
    (_, c, other) => `case ${c} when 'call' then ${feature('calls')} ${other ? 'else' : "when 'telegram' then"} ${feature('telegram')} end`);

test('마지막 정의에 줄마다 묻는 읽기 조건이 없다: 새 정책은 한 번만 묻기로 쓴다', () => {
  // 막히면: private.app_is_workspace_owner(workspace_id) 대신 workspace_id = any (array(select private.app_my_owner_workspaces())),
  //         private.app_workspace_has_feature(workspace_id, 'x') 대신 workspace_id = any (array(select private.app_my_feature_workspaces('x'))).
  //         USING만 본다. WITH CHECK는 쓰는 줄에서만 묻는다.
  const slow = [...finalPolicies().values()].filter(p => asksEveryRow(p.using) && !NOT_IN_PRODUCTION.has(p.table)).map(p => `${p.version} ${p.table}.${p.name}`);
  assert.deepEqual(slow, []);
  assert.ok(before.size > 290, '정책을 빠짐없이 읽었는지');
});

test('검사가 실제로 잡는다: 줄마다 묻기는 걸리고 한 번만 묻기는 지나간다', () => {
  assert.ok(asksEveryRow('private.app_is_workspace_owner(workspace_id)'));
  assert.ok(asksEveryRow("deleted_at is null and private.app_workspace_has_feature (workspace_id, 'calls')"));
  assert.ok(!asksEveryRow(`workspace_id = ${OWNERS} and ${feature('calls')}`));
  assert.deepEqual(statements("select ';' ; -- a;\ndo $x$ begin; end $x$;"), ["select ';'", 'do $x$ begin; end $x$']);
});

test('209개 정책: 이름·표·명령·역할·종류·WITH CHECK 그대로, USING은 확인 부분만 바뀐다. 다른 정책은 그대로', () => {
  const changes = p => asksEveryRow(p.using) && !NOT_IN_PRODUCTION.has(p.table), targets = [...before.values()].filter(changes);
  assert.equal(targets.length, 209); assert.equal(done.size, before.size);
  for (const [key, old] of before) {
    const now = done.get(key);
    if (!changes(old)) { assert.deepEqual(now, old, key); continue; }
    assert.equal(old.roles, 'authenticated', key);
    assert.deepEqual({...now, version: ''}, {...old, version: '', using: once(old.using)}, key);
  }
});

for (const [version, name, policies, tables] of FILES) {
  const sql = readFileSync(`supabase/migrations/${version}_${name}.sql`, 'utf8'), doc = x => readFileSync(`docs/${version}_${name}.${x}`, 'utf8');
  test(`${name}: 짝 파일 5개, 일상어 3줄, 확인 SQL은 SELECT 한 문장, 승인형 계획이 받는다`, () => {
    for (const x of ['precheck.sql', 'snapshot.sql', 'postcheck.sql', 'rollback.sql', 'summary.md']) assert.ok(existsSync(`docs/${version}_${name}.${x}`), x);
    const lines = doc('summary.md').trim().split('\n');
    assert.equal(lines.length, 3);
    assert.match(lines[0], /^무엇이 바뀌나:/); assert.match(lines[1], /^잘못되면:/); assert.match(lines[2], /^되돌리는 법:/);
    for (const x of ['precheck', 'snapshot', 'postcheck']) { const s = statements(doc(`${x}.sql`)); assert.equal(s.length, 1, x); assert.match(s[0], /^select /, x); }
    const plan = prepareMigration({mode: 'apply', version, runId: '1', root: process.cwd()});
    assert.equal(plan.policyReplacements.length, policies); assert.equal(new Set(plan.policyReplacements.map(r => r.table)).size, tables); assert.deepEqual(plan.targets, []);
  });
  test(`${name}: 정책 교체 말고는 아무것도 안 하고, 되돌리기는 원래 식 그대로`, () => {
    const body = statements(sql).map(flat);
    const rest = body.filter(s => !/^(drop|create) policy \w+ on public\.app_\w+/.test(s)).map(s => s.split(' ').slice(0, 2).join(' '));
    assert.deepEqual(rest, ['begin', 'set local', 'set local', 'do $$', 'do $$', 'insert into', 'commit']);
    for (const s of body.filter(s => s.startsWith('create policy'))) assert.ok(/ to authenticated using \(/.test(s) && !/\brtw_|\banon\b|using \(true\)/.test(s), s.slice(0, 120));
    const back = flat(doc('rollback.sql'));
    for (const p of before.values()) {
      if (!sql.includes(`create policy ${p.name} on public.${p.table} `)) continue;
      const text = `create policy ${p.name} on public.${p.table}${p.kind === 'restrictive' ? ' as restrictive' : ''} for ${p.cmd} to authenticated using (${p.using})${p.check ? ` with check (${p.check})` : ''};`;
      assert.ok(back.includes(text), `${p.table}.${p.name}`);
      for (const part of [sql, doc('precheck.sql'), doc('postcheck.sql')]) assert.ok(part.includes(`('${p.table}','${p.name}',`), p.name);
    }
    assert.equal((back.match(/create policy /g) || []).length, policies);
  });
}
