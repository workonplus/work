// 옷장 코디 그림 보기(요청 #4756): 노트 폴더 보기 설정 함수에 wardrobe.worn 열쇠를 더하는 migration의 정적 지킴. DB·production 없음.
// 새 표·정책·권한 없음 · 앞 판 원문 해시 확인 뒤 교체 · 앞 판 원문에 worn 검사만 더함 · 짝 파일 5개 · 되돌리기는 앞 판 원문.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, existsSync} from 'node:fs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';

const V = '20261220040000', N = 'wardrobe_worn', NAME = 'create or replace function public.app_note_folder_set_table_view';
const sql = readFileSync(`supabase/migrations/${V}_${N}.sql`, 'utf8');
const rollback = readFileSync(`docs/${V}_${N}.rollback.sql`, 'utf8');
const prior = readFileSync('supabase/migrations/20261219050000_wardrobe_source.sql', 'utf8');
const flat = s => s.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').toLowerCase();
const bodyOf = s => { const a = s.indexOf('$$', s.indexOf(NAME)) + 2; return s.slice(a, s.indexOf('$$', a)); };
const md5 = s => createHash('md5').update(s).digest('hex');

test('짝 파일 5개, summary는 일상어 3줄, 확인 SQL은 SELECT 한 문장, 승인형 계획이 받는다', () => {
  for (const x of ['precheck.sql', 'snapshot.sql', 'postcheck.sql', 'rollback.sql', 'summary.md']) assert.ok(existsSync(`docs/${V}_${N}.${x}`), x);
  const lines = readFileSync(`docs/${V}_${N}.summary.md`, 'utf8').trim().split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^무엇이 바뀌나:/); assert.match(lines[1], /^잘못되면:/); assert.match(lines[2], /^되돌리는 법:/);
  for (const x of ['precheck', 'snapshot', 'postcheck']) {
    const statements = flat(readFileSync(`docs/${V}_${N}.${x}.sql`, 'utf8')).split(';').map(t => t.trim()).filter(Boolean);
    assert.equal(statements.length, 1, x); assert.match(statements[0], /^(select|with) /, x);
  }
  assert.equal(prepareMigration({mode: 'apply', version: V, runId: '1', root: process.cwd()}).name, N);
});

test('표·정책·RLS·트리거·표 권한을 건드리지 않고, 실행권은 authenticated만', () => {
  const body = flat(sql);
  assert.doesNotMatch(body, /\b(create|alter|drop) (table|policy|trigger|role|schema)\b|row level security|\bdelete from\b|grant [^;]*on table/);
  assert.deepEqual([...body.matchAll(/grant [^;]+;/g)].map(m => m[0]), ['grant execute on function public.app_note_folder_set_table_view(uuid, jsonb) to authenticated;']);
  assert.match(body, /revoke all on function public\.app_note_folder_set_table_view\(uuid, jsonb\) from public, anon, authenticated, service_role;/);
  assert.equal((body.match(/security definer/g) || []).length, 1);
  assert.match(body, /security definer set search_path = ''/);
  assert.match(body, /commit;\s*$/);
});

test("새 원문 = 앞 판 원문 + 'worn' 검사 하나, 되돌리기는 앞 판 원문", () => {
  const before = bodyOf(prior), after = bodyOf(sql);
  const stripped = after.replace(", 'source', 'worn'))", ", 'source'))").replace(/         -- 코디 그림[^\n]*\n         or \(p_view -> 'wardrobe' \? 'worn' and [^\n]*<> 'boolean'\)\n/, '');
  assert.equal(stripped, before);
  assert.ok(sql.includes(`md5(prosrc) = '${md5(before)}'`) && sql.includes(`md5(prosrc) = '${md5(after)}'`));
  assert.equal(bodyOf(rollback), before);
});
