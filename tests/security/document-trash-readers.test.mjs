import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// TRASH-자료실자료 ①(20261217150000_document_trash_cols, 이슈 #3636, 설계 docs/design/library-document-trash.md 3절): 자료 휴지통 행(deleted_at)이 다른 길로 새지 않게 하는 구조 시험.
// 숨김 정책(restrictive, 대상 PUBLIC)은 로그인 사용자 권한으로 읽는 길을 거른다. 건너뛰는 길은 SECURITY DEFINER 함수·서버 키(service_role) Edge뿐이라 그 목록을 저장소 원문으로 고정한다.
// 새 읽기 길이 생기면 여기서 실패하므로, 그때 거르기를 넣고 목록(과 migration 사전 확인 목록)을 고친다.
const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const STEM = '20261217150000_document_trash_cols';
const MIGRATION = read(`supabase/migrations/${STEM}.sql`);

function latestFunctions() {
  const dir = new URL('supabase/migrations/', root);
  const files = readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f)).sort();
  const latest = new Map();
  const head = /create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\(/gi;
  for (const file of files) {
    const sql = readFileSync(new URL(file, dir), 'utf8');
    for (const m of sql.matchAll(head)) {
      let name = m[1].toLowerCase();
      if (!name.includes('.')) name = `public.${name}`;
      const rest = sql.slice(m.index);
      const tag = rest.match(/\sas\s+(\$[\w]*\$)/i);
      if (!tag) continue;
      const start = tag.index + tag[0].length;
      latest.set(name, { file, header: rest.slice(0, tag.index), body: rest.slice(start, rest.indexOf(tag[1], start)) });
    }
    for (const m of sql.matchAll(/drop\s+function\s+(?:if\s+exists\s+)?([\w.]+)/gi)) {
      let name = m[1].toLowerCase();
      if (!name.includes('.')) name = `public.${name}`;
      latest.delete(name);
    }
  }
  return latest;
}

test('app_documents를 읽는 SECURITY DEFINER 함수는 migration 사전 확인의 알려진 목록뿐이다', () => {
  const known = new Set([...MIGRATION.matchAll(/p\.proname in \(([^)]*)\)/g)].flatMap((m) => [...m[1].matchAll(/'([a-z_0-9]+)'/g)].map((x) => x[1])));
  // ②(20261218100000_document_trash_db): 휴지통 함수 셋은 주인에게 휴지통 자료만 다룬다(살아 있는 자료를 내보내지 않음), 가로채기는 지우는 그 행만.
  const latest = latestFunctions();
  for (const name of ['app_trash_list', 'app_trash_restore', 'app_trash_purge']) {
    const body = latest.get(`public.${name}`).body, part = body.slice(body.indexOf("p_kind = 'document'"));
    assert.ok(part.length > 1 && part.includes('private.app_is_workspace_owner('), name);
    for (const m of part.matchAll(/(?:from|update) public\.app_documents d[\s\S]*?(?:;|order by|\), '\[\]'|\) then)/g)) assert.match(m[0], /d\.deleted_at is not null/, `${name}: 휴지통 행만`);
    known.add(name);
  }
  known.add('app_trash_document_before_delete');
  // RLS-주인확인한번 ③(20270101050000): 자료 요약 읽기 정책이 부르는 목록. 자료 내용 없이 내 작업공간 자료의 id만 주고, 휴지통 자료도 app_is_owner_document와 똑같이 센다(거르면 뜻이 달라진다).
  assert.match(latest.get('private.app_my_owner_documents').body, /^\s*select d\.id\s+from public\.app_documents d\s+where d\.workspace_id in \(select private\.app_my_owner_workspaces\(\)\)\s*$/);
  known.add('app_my_owner_documents');
  // 업무 자료에 바로 올리기(20270110000000): 같은 드라이브 파일이 이미 있는지만 보고(휴지통 자료도 세야 두 번 등록되지 않는다) 방금 넣은 한 줄만 돌려준다.
  const commit = latest.get('public.app_mcp_library_commit').body;
  assert.equal((commit.match(/(?:from|join|into|update) public\.app_documents\b/g) || []).length, 2);
  assert.match(commit, /if exists \(select 1 from public\.app_documents d where d\.workspace_id = v_ws and d\.file_id = v_file_id\) then/);
  assert.match(commit, /insert into public\.app_documents [\s\S]*?returning \* into v_doc;/);
  known.add('app_mcp_library_commit');
  const definers = [...latest].filter(([, f]) => /security\s+definer/i.test(f.header) && /app_documents(?![a-z0-9_])/.test(f.body)).map(([n]) => n.split('.')[1]);
  assert.ok(definers.length >= 6, '목록을 못 찾음');
  for (const name of definers) assert.ok(known.has(name), `${name}: 사전 확인 알려진 목록에 없음 — 휴지통 자료를 거르는지 정하고 목록에 더하세요`);
});

test('서버 키로 자료를 읽는 Edge는 휴지통 자료를 직접 거른다', () => {
  assert.match(read('supabase/functions/document-actions/index.ts'), /app_documents\?id=eq\.\$\{encodeURIComponent\(id\)\}&deleted_at=is\.null&select=id,workspace_id,file_id,file_name,mime_type,file_size,extraction_status/);
  const lib = read('supabase/functions/library-files/index.ts');
  assert.equal((lib.match(/\.eq\('id',documentId\)\.is\('deleted_at',null\)\.maybeSingle\(\)/g) || []).length, 2);
  assert.match(read('supabase/functions/workspace-drive/index.ts'), /\.eq\('id',documentId\)\.is\('deleted_at',null\)\.maybeSingle\(\)/);
  assert.match(read('supabase/functions/drive-summary/core.mjs'), /dbRows\('app_documents', \{[^}]*deleted_at: 'is\.null' \}\)/);
  assert.match(read('supabase/functions/_shared/hwp-edit.ts'), /&deleted_at=is\.null&select=id,workspace_id,file_id,file_name&limit=1/);
});

test('Drive 원본을 지워도 되는지 묻는 곳은 휴지통 자료까지 보는 공용 참조 확인 함수로 묻는다(자료 표를 직접 읽지 않음)', () => {
  for (const [path, rx] of [
    ['supabase/functions/basket-files/note-delete.ts', /rpc\(\s*"app_document_file_refs"/],
    ['supabase/functions/google-calendar/event-files.ts', /rpc\("app_document_file_refs"/],
    ['supabase/functions/meeting-transcribe/index.ts', /rpc\('app_document_file_refs'/],
  ]) {
    const src = read(path);
    assert.match(src, rx, path);
    assert.doesNotMatch(src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''), /\.from\(\s*["']app_documents["']\s*\)\s*\.select\(\s*["']file_id["']|\.from\("app_documents"\)\.select\("id"\)/, `${path}: 자료 표 직접 읽기가 남음`);
  }
  // 같은 파일 참조 확인(서버 키, 휴지통 포함)은 거르지 않는다.
  for (const path of ['supabase/functions/document-actions/file-trash.ts', 'supabase/functions/basket-files/photo-prune.ts']) {
    const lines = read(path).split('\n').filter((l) => /app_documents/.test(l) && !/^\s*\/\//.test(l));
    assert.ok(lines.length > 0, path);
    for (const l of lines) assert.doesNotMatch(l, /deleted_at/, `${path}: 참조 확인은 휴지통 자료도 센다`);
  }
});

// TRASH-자료실자료 ②: 자료 행을 지우는 서버 길은 공용 document-purge.ts 하나이고, 휴지통 행만 지운다. 앱 화면은 자료 행을 직접 지우지 않는다.
test('자료 행을 지우는 Edge 길은 _shared/document-purge.ts 하나뿐이고 휴지통 조건이 붙는다', () => {
  const dir = new URL('supabase/functions/', root), hits = [];
  for (const f of readdirSync(dir, { recursive: true })) {
    if (!/\.(ts|mjs)$/.test(f)) continue;
    for (const line of readFileSync(new URL(f, dir), 'utf8').split('\n')) {
      if (/app_documents[`'"?]/.test(line) && (/method: 'DELETE'/.test(line) || /from\(['"]app_documents['"]\)[^;]*\.delete\(/.test(line))) { hits.push(f); assert.match(line, /deleted_at=not\.is\.null/, f); }
    }
  }
  assert.deepEqual(hits, ['_shared/document-purge.ts']);
});

test('migration: 칸·숨김 정책·찾기 거르기·공용 참조 확인(주인만·authenticated만)', () => {
  const code = MIGRATION.replace(/--.*$/gm, '');
  assert.match(code, /add column deleted_at timestamptz;/);
  assert.match(code, /create policy app_documents_trash_hidden on public\.app_documents as restrictive for all to public\s+using \(deleted_at is null\) with check \(deleted_at is null\);/);
  assert.equal((code.match(/d\.deleted_at is null/g) || []).length >= 2, true);
  assert.match(code, /create or replace function public\.app_document_file_refs[\s\S]*security definer[\s\S]*private\.app_is_workspace_owner\(p_workspace_id\)/);
  assert.match(code, /revoke all on function public\.app_document_file_refs\(uuid, text\[\]\) from public, anon, authenticated, service_role;\s*grant execute on function public\.app_document_file_refs\(uuid, text\[\]\) to authenticated;/);
  assert.doesNotMatch(code, /to anon|grant\s+(select|insert|update|delete|all)\b/i);
});
