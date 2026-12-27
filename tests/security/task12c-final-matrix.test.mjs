import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');
const edge = (name) => read(`supabase/functions/${name}/index.ts`);

const ACTORS = ['anon', 'non_member', 'admin', 'owner'];
const SERVICE_ROLE_EDGES = [
  'document-actions',
  'workspace-drive',
  'library-files',
  'meeting-files',
  'meeting-ai-draft',
  'page-ai-draft',
  'event-media',
];

test('Task 12C keeps the four-actor DB matrix transactional and complete', () => {
  const matrix = read('supabase/tests/authz_sole_owner.sql');

  assert.match(matrix, /^begin\s*;/im);
  assert.match(matrix, /^rollback\s*;/im);
  for (const actor of ACTORS) {
    assert.match(matrix, new RegExp(`['\"]${actor}['\"]`), `missing DB actor ${actor}`);
  }
  assert.match(matrix, /select id::text from public\.app_workspaces where slug='kptu-work'/i);
  assert.match(matrix, /insert into public\.app_workspaces[\s\S]*?on conflict \(slug\) do nothing/i,
    'the rollback-only fixture must reuse, not collide with, the production workspace');
  assert.match(matrix, /insert into public\.app_pages[\s\S]*?on conflict \(workspace_id, slug\) do nothing/i,
    'the public projection fixture must coexist with the production unlisted page');
  assert.equal((matrix.match(/12a00000-0000-4000-8000-000000000001/g) || []).length, 1,
    'the fixed workspace UUID may only be the empty-baseline fallback');
  assert.match(matrix, /app_public_post\('task12a-public'\)/i);
  assert.match(matrix, /OWNER CRUD UPDATED/i);
});

test('Task 12C keeps every audited service-role Edge path behind exact owner membership', () => {
  for (const name of SERVICE_ROLE_EDGES) {
    const source = edge(name);
    assert.match(source, /auth\.getUser\(|\/auth\/v1\/user/, `${name} must authenticate the bearer`);
    assert.match(source, /app_workspace_members/, `${name} must resolve server-side workspace membership`);
    assert.match(source, /role\s*!==\s*['\"]owner['\"]/, `${name} must reject every non-owner role`);
  }
});

test('Task 12C keeps the DB public projections (Web1 pages removed in C1-b) while Web2 anonymous access stays login-gated', () => {
  const loader = read('app/loader-v2.js');
  const migration = read('supabase/migrations/20260925084844_task12a_sole_owner_db.sql');

  assert.equal(existsSync(new URL('app/public-workspace.js', ROOT)), false);
  // WEB1-페이지삭제 C1-b: the Web1 client is gone; the RPC itself is not revoked by this repository (no DB change).
  assert.equal(existsSync(new URL('p/public-post.js', ROOT)), false);
  assert.doesNotMatch(migration, /revoke\s+execute\s+on\s+function\s+public\.app_public_(?:post|workspace_index)/i);
  assert.match(loader, /if\(!authenticated\)\s*\{[\s\S]*?redirectToLogin\(\);[\s\S]*?return;/);
  assert.ok(loader.indexOf("import('./app-router.js") > loader.indexOf('if(!authenticated)'));
});

test('Task 12C leaves Google Calendar, Tasks, and Drive return paths intact', () => {
  const calendar = edge('google-calendar');
  const tasks = edge('google-tasks');
  const callback = edge('public-policy-drive');

  assert.match(calendar, /const raw='calendar\.'\+platform/);
  assert.match(tasks, /const raw='tasks\.'\+platform/);
  // S71-01: 동의 화면 주소는 공용 도우미(reviewAuthUrl)가 같은 CALLBACK으로 만든다.
  assert.match(calendar, /reviewAuthUrl\(\{cfg,redirectUri:CALLBACK,/);
  // 돌아갈 화면은 앱 주소 하나, 화면(일정·자료실)만 가른다. 마무리는 로그인한 화면이 finish로 부른다.
  assert.match(callback, /const APP_URL = 'https:\/\/workonplus\.com\/work\/app\/';/);
  assert.match(callback, /u\.searchParams\.set\('view', drive \? 'library' : 'calendar'\)/);
  assert.match(callback, /requestedAction === 'finish'/);
});

test('Task 12C final matrix remains mandatory in authorization CI', () => {
  const workflow = read('.github/workflows/authz-security-check.yml');

  assert.match(workflow, /node --test tests\/security\/\*\.test\.mjs/);
  assert.match(workflow, /supabase\/tests\/authz_sole_owner\.sql/);
});
