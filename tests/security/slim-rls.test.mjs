// 이용자 기능 줄이기 PR 6(20261227070000_slim_users_write_gate, 이슈 #5071, 설계 docs/design/slim-users.md 3-3): 파일 모양과 대상 표 고르기.
// DB에서 실제로 거절·통과하는 것은 tests/auth-handoff/slim-write-gate-db.test.mjs(새 PostgreSQL)가 본다. 여기는 네트워크·DB 없이 원문만 본다.
// - 읽기는 손대지 않는다: 새 정책은 넣기·고치기·지우기뿐이고 모두 restrictive·로그인 역할만. 새 권한 없음.
// - 대상 표는 '남기는 화면이 쓰지 않음'을 확인한 것만: 남기는 화면이 쓰는 표가 대상에 들어오거나, 대상 표를 남기는 화면이 쓰기 시작하면 실패.
// - 업무 자료 트리거는 로그인 역할일 때만 기능 확인 함수에 닿는다(서버 키에는 그 함수 실행 권한이 없다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';

const root = new URL('../../', import.meta.url).pathname;
const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const stem = '20261227070000_slim_users_write_gate';
const sql = read(`supabase/migrations/${stem}.sql`), code = sql.replace(/--.*$/gm, '');
const PHOTO = ['app_photo_tags', 'app_photo_tag_items', 'app_photo_alikes', 'app_photo_word_skips', 'app_photo_info_edits'];
const FULL = "private.app_workspace_has_feature(workspace_id, 'full_app')";
// USING은 한 번만 묻기(rls-owner-rest-migration.test.mjs가 줄마다 묻는 USING을 막는다). WITH CHECK는 쓰는 줄에서만 묻는다.
const ONCE = "workspace_id = any (array(select private.app_my_feature_workspaces('full_app')))";

test('승인형 DB workflow 확장 규칙을 지나고 짝 파일 다섯이 있다', () => {
  for (const mode of ['apply', 'dry-run']) assert.equal(prepareMigration({mode, version: '20261227070000', runId: '1', root}).flow, 'full');
  for (const kind of ['precheck.sql', 'postcheck.sql', 'snapshot.sql', 'rollback.sql', 'summary.md']) assert.ok(read(`docs/${stem}.${kind}`).length > 100, kind);
  assert.match(read('docs/migration-history.md'), /\| `20261227070000_slim_users_write_gate\.sql` \| 미적용 \|/);
  assert.equal(read(`docs/${stem}.summary.md`).trim().split('\n').length, 3);
});

test('정책: restrictive·로그인 역할·쓰기 명령만 16개(읽기 정책 없음), 판정은 full_app 하나, 새 권한 없음', () => {
  const policies = [...code.matchAll(/create policy (\w+) on public\.(\w+) as (\w+) for (\w+) to (\w+)\s+([^;]+);/g)].map(m => ({name: m[1], table: m[2], kind: m[3], cmd: m[4], role: m[5], body: m[6].replace(/\s+/g, ' ').trim()}));
  assert.equal(policies.length, 16);
  assert.equal((code.match(/create policy/g) || []).length, 16, '모양이 다른 정책이 없다');
  for (const p of policies) {
    assert.equal(p.kind, 'restrictive', p.table); assert.equal(p.role, 'authenticated', p.table);
    assert.ok(['insert', 'update', 'delete'].includes(p.cmd), `${p.table} ${p.cmd}`);
    assert.equal(p.name, 'slim_full_app_' + p.cmd);
    assert.equal(p.body, p.cmd === 'insert' ? `with check (${FULL})` : p.cmd === 'update' ? `using (${ONCE}) with check (${FULL})` : `using (${ONCE})`);
  }
  assert.deepEqual(policies.filter(p => p.table !== 'app_documents').map(p => `${p.table}.${p.cmd}`).sort(), PHOTO.flatMap(t => ['insert', 'update', 'delete'].map(c => `${t}.${c}`)).sort());
  assert.deepEqual(policies.filter(p => p.table === 'app_documents').map(p => p.cmd), ['delete'], '업무 자료는 직접 지우기만 정책으로(넣기는 남기는 기능이 쓴다)');
  assert.doesNotMatch(code, /\bgrant\b|drop policy|alter policy|disable row level security|\bto\s+(anon|public)\b|rtw_/i);
  assert.doesNotMatch(code, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, '고정 id 없음');
});

test('업무 자료 트리거: 부른 역할 그대로 돌고, 로그인 역할이 아니면 기능 확인 함수에 닿기 전에 돌아간다', () => {
  const fn = code.slice(code.indexOf('create function private.app_documents_slim_update()'), code.indexOf('create trigger app_documents_slim_update'));
  assert.doesNotMatch(fn, /security definer/i); assert.match(fn, /set search_path = ''/);
  const out = fn.indexOf("if pg_catalog.current_user() <> 'authenticated' then\n    return new;"), same = fn.indexOf('is not distinct from'), ask = fn.indexOf('private.app_workspace_has_feature(');
  assert.ok(out > 0 && same > out && ask > same, '역할 확인 → 바뀐 칸 확인 → 기능 확인 차례(문장이 나뉘어 있다)');
  assert.equal(fn.split('private.app_workspace_has_feature(').length - 1, 1);
  // 막는 칸은 파일 바꾸기 칸·자료 정보 칸뿐. 남기는 화면·첨부 이름 바꾸기가 고치는 칸은 막지 않는다.
  const guarded = [...fn.matchAll(/new\.(\w+) is not distinct from old\.\1/g)].map(m => m[1]).sort();
  assert.deepEqual(guarded, ['description', 'document_date', 'drive_url', 'file_id', 'file_size', 'mime_type', 'source', 'tags']);
  for (const kept of ['title', 'file_name', 'category', 'project_id', 'organization_id', 'meeting_id', 'updated_at', 'deleted_at', 'extracted_text', 'extraction_status']) assert.equal(guarded.includes(kept), false, kept);
  assert.match(code, /revoke all on function private\.app_documents_slim_update\(\) from public, anon, authenticated, service_role;/);
  assert.match(code, /create trigger app_documents_slim_update before update on public\.app_documents\s+for each row execute function private\.app_documents_slim_update\(\);/);
});

test('AI 연결 읽기 문지기: 앞 판(봇이 든 판) 본문에 전체 기능 확인 한 묶음만 더했다(되돌리기 파일은 앞 판 본문 그대로)', () => {
  const old = read('supabase/migrations/20261226000000_tg_bot_db.sql');
  const cut = (text, from = 0) => { const i = text.indexOf('create or replace function private.app_mcp_gate(p_tool text)', from); return text.slice(i, text.indexOf('revoke all on function private.app_mcp_gate(text) from public, anon, service_role;', i)); };
  const before = cut(old), after = cut(sql), back = cut(read(`docs/${stem}.rollback.sql`));
  assert.ok(before.length > 3000);
  assert.equal(back, before, 'rollback은 앞 판 본문 글자 그대로');
  for (const keep of ['private.app_mcp_tgb_read_tools()', "v_c.kind not in ('general', 'bot')", "private.app_workspace_has_feature(v_ws, 'tg_bot')", 'v_per_min']) assert.ok(after.includes(keep), '봇 줄이 남아 있다: ' + keep);
  const added = after.split('\n').filter(line => !before.split('\n').includes(line));
  assert.deepEqual(added.map(l => l.trim()).filter(l => !l.startsWith('--')), ["if not private.app_workspace_has_feature(v_ws, 'full_app') then"]);
  assert.equal(after.split('\n').length - before.split('\n').length, 4);
  const at = after.indexOf("private.app_workspace_has_feature(v_ws, 'full_app')");
  assert.ok(at > after.indexOf('not private.app_is_workspace_owner(v_ws)') && at < after.indexOf('from public.app_mcp_clients c'), '작업공간 확인 뒤, 연결 줄을 읽기 전');
  // 문지기 함수를 다시 만든 더 새 migration이 없다(있으면 이 파일의 본문도 그 판에 맞춰야 한다).
  const later = readdirSync(new URL('../../supabase/migrations/', import.meta.url)).filter(f => f.slice(0, 14) > '20261226000000' && f.slice(0, 14) < '20261227070000' && /function private\.app_mcp_gate\(p_tool text\)/.test(read('supabase/migrations/' + f)));
  assert.deepEqual(later, []);
});

test('대상 표 고르기: 사진 표 다섯은 사진 화면 파일만 쓰고, 남기는 화면이 쓰는 표는 대상이 아니다', () => {
  const appFiles = readdirSync(new URL('../../app/', import.meta.url)).filter(f => /\.(js|mjs)$/.test(f));
  const users = table => appFiles.filter(f => new RegExp(`rest/v1/${table}\\b`).test(read('app/' + f))).sort();
  // 사진 화면(끄는 화면)과 그 속 파일들. 이 묶음 밖 파일이 대상 표를 쓰기 시작하면 정책이 남기는 기능을 막을 수 있다.
  const PHOTO_SCREEN = ['photo-alike.js', 'photo-info-edit.js', 'photo-tags.js', 'photo-words.js'];
  for (const table of PHOTO) for (const f of users(table)) assert.ok(PHOTO_SCREEN.includes(f), `${table}를 ${f}가 쓴다 — 남기는 화면인지 확인`);
  // 뺀 표와 그 까닭(남기는 화면이 쓴다). 까닭이 사라지면 설계 3-3대로 대상에 넣을 수 있다.
  assert.match(read('app/diary-data.js'), /from '\.\/photo-thumbs\.js'/, '일기가 작은 그림 표를 쓴다');
  assert.match(read('app/after-first-screen.mjs'), /import\('\.\/photo-twin-words\.js'\)/, '폰 앱이 뒤에서 낱말 표에 넣는다'); // 첫 화면 뒤에 시작하는 일(loader-v2.js가 첫 화면 뒤에 부른다)
  const kept = {app_photo_thumbs: 'photo-thumbs.js', app_photo_words: 'photo-twin-words.js', app_library_folder_items: 'org-files-folder.js'};
  for (const [table, file] of Object.entries(kept)) {
    assert.ok(users(table).includes(file), `${table}: ${file}`);
    assert.equal(code.includes(`public.${table} `) || code.includes(`public.${table}\n`), false, table + '는 대상이 아니다');
  }
  assert.equal(/on public\.app_library_folders\b/.test(code), false);
});
