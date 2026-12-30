import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { withEdgeShared } from './helpers/edge-shared.mjs';
import { drivePlace, metaUrl, parsePlaceRequest } from '../../supabase/functions/workspace-drive/drive-place.mjs';
import { gatherCandidates, gatherFolders, gatherIntoNewRoot, GatherError, parseGatherRequest } from '../../supabase/functions/_shared/gather-folders.mjs';
import { appPlaced, DriveFail, MIRROR_BUDGET_MS, mirrorLibrary, parseMirrorBody } from '../../supabase/functions/_shared/library-mirror.mjs';
import { ChangesFail, parseDriveState, readChanges } from '../../supabase/functions/_shared/drive-changes.mjs';

// EDGE-워크스페이스401: workspace-drive (verify_jwt=false, auth in code) answers 401 when the caller is not logged in
// (no token, malformed, forged, revoked, or expired) so runtime-client.js refreshes the session once and retries.
// Input errors keep 400 and an auth server outage keeps 400 (a second 401 would make the app drop a valid session).
// Runs the real handler against a mocked Supabase; no network calls.
const SOURCE = stripTypeScriptTypes(
  withEdgeShared(readFileSync(new URL('../../supabase/functions/workspace-drive/index.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, ''),
  { mode: 'strip' }
);

const AUTH = {
  'token-a': { data: { user: { id: 'user-a' } }, error: null },
  'not-a-jwt': { data: { user: null }, error: { status: 403, code: 'bad_jwt', message: 'invalid JWT' } },
  'expired-jwt': { data: { user: null }, error: { status: 403, code: 'bad_jwt', message: 'token is expired' } },
  'revoked-jwt': { data: { user: null }, error: { status: 401, message: 'Unauthorized' } },
  'no-status': { data: { user: null }, error: { message: 'invalid JWT' } },
  'no-user': { data: { user: null }, error: null },
  'auth-down': { data: { user: null }, error: { status: 503, message: 'Service Unavailable' } },
  'auth-offline': { data: { user: null }, error: { status: 0, message: 'fetch failed' } }
};

function harness() {
  const calls = { db: [], fetch: [] };
  const query = table => {
    const b = {
      select: () => b, eq: () => b, is: () => b, gt: () => b, limit: async () => { calls.db.push(table); return { data: [], error: null }; }, insert: async () => ({ error: null }), update: () => b, upsert: async () => ({ error: null }),
      maybeSingle: async () => { calls.db.push(table); return { data: null, error: null }; },
      single: async () => { calls.db.push(table); return { data: null, error: { message: 'unexpected' } }; }
    };
    return b;
  };
  // 이슈 #5071: 이 시험의 작업공간은 전체 기능(full_app)이다(줄인 작업공간의 거절은 slim-edge-functions.test.mjs).
  const client = { auth: { getUser: async token => AUTH[token] || AUTH['no-status'] }, from: query, rpc: async fn => (fn === 'app_workspace_is_full' ? { data: true, error: null } : { data: null, error: { message: 'unexpected rpc ' + fn } }) };
  let handler = null;
  const Deno = {
    env: { get: key => ({ SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'service' }[key]) },
    serve: fn => { handler = fn; }
  };
  const quiet = { log: () => {}, error: () => {}, warn: () => {} };
  const readMultipartForm = async () => new FormData();
  const fetchMock = async url => { calls.fetch.push(String(url)); throw new Error('unexpected fetch ' + url); };
  new Function('Deno', 'createClient', 'readMultipartForm', 'fetch', 'console', 'drivePlace', 'metaUrl', 'parsePlaceRequest', 'DriveFail', 'MIRROR_BUDGET_MS', 'mirrorLibrary', 'parseMirrorBody', 'gatherCandidates', 'gatherFolders', 'gatherIntoNewRoot', 'GatherError', 'parseGatherRequest', 'appPlaced', 'ChangesFail', 'parseDriveState', 'readChanges', SOURCE)(Deno, () => client, readMultipartForm, fetchMock, quiet, drivePlace, metaUrl, parsePlaceRequest, DriveFail, MIRROR_BUDGET_MS, mirrorLibrary, parseMirrorBody, gatherCandidates, gatherFolders, gatherIntoNewRoot, GatherError, parseGatherRequest, appPlaced, ChangesFail, parseDriveState, readChanges);
  return { handler, calls };
}

async function send(h, { token = null, method = 'POST', action = '', body } = {}) {
  const u = new URL('https://sb.example/functions/v1/workspace-drive');
  if (action) u.searchParams.set('action', action);
  const headers = { 'Content-Type': 'application/json', Origin: 'https://desk.bokdoong.com' };
  if (token !== null) headers.Authorization = 'Bearer ' + token;
  const response = await h.handler(new Request(u, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));
  const text = await response.text();
  let data = null; try { data = JSON.parse(text); } catch { data = text; }
  return { status: response.status, body: data, headers: response.headers };
}

const REQUESTS = [
  { body: {} },
  { action: 'upload' },
  { action: 'download-token', body: { document_id: 'doc-1' } },
  { action: 'unknown', body: {} }
];

test('workspace-drive: no Authorization header or an empty bearer answers 401 before any DB or Drive call', async () => {
  for (const token of [null, '']) {
    for (const req of REQUESTS) {
      const h = harness();
      const r = await send(h, { token, ...req });
      assert.equal(r.status, 401, `${JSON.stringify(req)} with token ${JSON.stringify(token)}`);
      assert.match(r.body.error, /로그인/);
      assert.equal(r.headers.get('Access-Control-Allow-Origin'), 'https://desk.bokdoong.com', 'CORS headers stay on the 401');
      assert.deepEqual(h.calls, { db: [], fetch: [] });
    }
  }
});

test('workspace-drive: malformed, forged, revoked, or expired tokens answer 401 before any DB or Drive call', async () => {
  for (const token of ['not-a-jwt', 'expired-jwt', 'revoked-jwt', 'no-status', 'no-user']) {
    for (const req of REQUESTS) {
      const h = harness();
      const r = await send(h, { token, ...req });
      assert.equal(r.status, 401, `${token} ${JSON.stringify(req)}`);
      assert.match(r.body.error, /로그인 세션을 확인할 수 없습니다/);
      assert.deepEqual(h.calls, { db: [], fetch: [] });
    }
  }
});

test('workspace-drive: an auth server outage keeps 400 so the app does not drop a valid session', async () => {
  for (const token of ['auth-down', 'auth-offline']) {
    const h = harness();
    const r = await send(h, { token, action: 'download-token', body: { document_id: 'doc-1' } });
    assert.equal(r.status, 400, token);
    assert.match(r.body.error, /로그인 세션을 확인할 수 없습니다/);
    assert.deepEqual(h.calls, { db: [], fetch: [] });
  }
});

test('workspace-drive: input errors of a logged-in caller stay 400', async () => {
  const h = harness();
  const missingDoc = await send(h, { token: 'token-a', action: 'download-token', body: {} });
  assert.equal(missingDoc.status, 400);
  assert.match(missingDoc.body.error, /document_id/);
  const missingFile = await send(h, { token: 'token-a', action: 'upload' });
  assert.equal(missingFile.status, 400);
  assert.match(missingFile.body.error, /프로젝트와 파일/);
  const unknown = await send(h, { token: 'token-a', action: 'nope', body: {} });
  assert.equal(unknown.status, 400);
  assert.equal(unknown.body.error, 'Unknown action');
});

test('workspace-drive: a non-authentication failure of a logged-in caller stays 400 (not found is not a login problem)', async () => {
  const h = harness();
  const r = await send(h, { token: 'token-a', action: 'download-token', body: { document_id: 'missing' } });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /파일을 찾을 수 없습니다/);
});

test('workspace-drive: the download link without a token keeps 400 and CORS preflight still answers', async () => {
  const h = harness();
  const dl = await send(h, { method: 'GET', action: 'download' });
  assert.equal(dl.status, 400);
  const pre = await h.handler(new Request('https://sb.example/functions/v1/workspace-drive', { method: 'OPTIONS', headers: { Origin: 'https://workonplus.github.io' } }));
  assert.equal(pre.status, 200);
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://workonplus.github.io');
  const foreign = await h.handler(new Request('https://sb.example/functions/v1/workspace-drive', { method: 'OPTIONS', headers: { Origin: 'https://bokdoong.com.evil.example' } }));
  assert.equal(foreign.status, 200);
  assert.equal(foreign.headers.get('Access-Control-Allow-Origin'), null);
});

// S69-20 ①: 자료실 저장 위치(GET ?action=drive-place)도 같은 로그인 확인 뒤에만, 자기 owner 작업공간만. 남의 것·없는 작업공간은 드라이브를 부르지 않는다.
test('workspace-drive drive-place: 로그인 없으면 401(DB·드라이브 호출 없음), owner 작업공간이 없으면 403(드라이브 호출 없음), 다른 값이 붙으면 400', async () => {
  for (const token of [null, '', 'not-a-jwt', 'expired-jwt']) {
    const h = harness();
    const r = await send(h, { token, method: 'GET', action: 'drive-place' });
    assert.equal(r.status, 401, String(token));
    assert.deepEqual(h.calls, { db: [], fetch: [] });
  }
  const h = harness();
  const r = await send(h, { token: 'token-a', method: 'GET', action: 'drive-place' });
  assert.equal(r.status, 403, JSON.stringify(r.body));
  assert.deepEqual(h.calls.fetch, []);
  const extra = harness();
  const u = new URL('https://sb.example/functions/v1/workspace-drive?action=drive-place&folder_id=x');
  const res = await extra.handler(new Request(u, { method: 'GET', headers: { Authorization: 'Bearer token-a', Origin: 'https://desk.bokdoong.com' } }));
  assert.equal(res.status, 400);
  assert.deepEqual(extra.calls, { db: [], fetch: [] });
});

// S69-20 ③④⑤: 드라이브 폴더 맞추기(POST ?action=drive-mirror)도 로그인 확인 뒤, 자기 owner 작업공간만, 정해진 모양만.
test('workspace-drive drive-mirror: 로그인 없으면 401, owner 작업공간이 없으면 403(드라이브 호출 없음), 모양이 틀리면 400', async () => {
  for (const token of [null, '', 'not-a-jwt']) {
    const h = harness();
    const r = await send(h, { token, action: 'drive-mirror', body: { mode: 'auto' } });
    assert.equal(r.status, 401, String(token));
    assert.deepEqual(h.calls, { db: [], fetch: [] });
  }
  const h = harness();
  const r = await send(h, { token: 'token-a', action: 'drive-mirror', body: { mode: 'auto' } });
  assert.equal(r.status, 403, '남의 작업공간·owner 아님은 거절');
  assert.deepEqual(h.calls.fetch, []);
  // S70-76: [드라이브 폴더 맞추기]('align')는 지웠다 — 모양이 틀린 요청과 같이 400.
  for (const body of [{}, { mode: 'all' }, { mode: 'align' }, { mode: 'auto', workspace_id: 'x' }, null]) {
    const b = harness();
    const bad = await send(b, { token: 'token-a', action: 'drive-mirror', body });
    assert.equal(bad.status, 400, JSON.stringify(body));
    assert.deepEqual(b.calls, { db: [], fetch: [] });
  }
});

// S70-76: [드라이브와 맞는지 보기](POST ?action=drive-check)는 지웠다 — 로그인해도 알 수 없는 요청(400), DB·드라이브 호출 없음.
test('workspace-drive drive-check: 지운 갈래라 400(DB·드라이브 호출 없음)', async () => {
  for (const body of [{ op: 'scan' }, { op: 'fix', all: true }, { op: 'undo', batch: 'abcdefgh1' }]) {
    const h = harness();
    const r = await send(h, { token: 'token-a', action: 'drive-check', body });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.deepEqual(h.calls.fetch, []);
  }
  assert.doesNotMatch(SOURCE, /drive-check'|scanLibrary|fixLibrary|undoLibrary/);
});

// S69-22: [앱 폴더 모으기](POST ?action=gather-folders)도 같은 로그인 확인 뒤에만, 자기 owner 작업공간만. 폴더 id 같은 다른 값은 400.
test('workspace-drive gather-folders: 로그인 없으면 401(DB·드라이브 호출 없음), owner 작업공간이 없으면 403(드라이브 호출 없음), 다른 값은 400', async () => {
  for (const token of [null, '', 'not-a-jwt', 'expired-jwt']) {
    const h = harness();
    const r = await send(h, { token, action: 'gather-folders', body: { dry_run: true } });
    assert.equal(r.status, 401, String(token));
    assert.deepEqual(h.calls, { db: [], fetch: [] });
  }
  const h = harness();
  const r = await send(h, { token: 'token-a', action: 'gather-folders', body: {} });
  assert.equal(r.status, 403, JSON.stringify(r.body));
  assert.deepEqual(h.calls.fetch, []);
  for (const body of [{ root_id: 'someone-else-folder' }, { dry_run: 'yes' }, []]) {
    const x = harness();
    const res = await send(x, { token: 'token-a', action: 'gather-folders', body });
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.deepEqual(x.calls, { db: [], fetch: [] });
  }
  const getAsk = harness();
  assert.notEqual((await send(getAsk, { token: 'token-a', method: 'GET', action: 'gather-folders' })).status, 200, 'GET으로는 옮기지 않는다');
  assert.match(SOURCE, /if\(!dryRun\)return json\(\{error:'더 이상 쓰지 않는 요청입니다\.',code:'gone'\},410\);/, 'S70-29: 옮기기 요청(dry_run 없음)은 410 — 버튼이 없어졌고 맨 위 앱 폴더를 처음 만들 때 서버가 저절로 한다');
  assert.doesNotMatch(SOURCE, /if\(!root\)root=await ensureRoot\(own,token\)/, '세기 요청은 맨 위 앱 폴더를 만들지 않는다');
  assert.deepEqual(getAsk.calls.fetch, []);
});

// S70-29: 자료실 ⋯ [드라이브와 맞는지 보기](POST ?action=drive-check)는 지웠다 — 어떤 모양이든 '없는 요청'(DB·드라이브 호출 없음).
test('workspace-drive drive-check: 지운 요청은 DB·드라이브를 부르지 않고 200 성공을 주지 않는다', async () => {
  for (const body of [{ op: 'scan' }, { op: 'fix', lines: [], all: true }, { op: 'undo', batch: 'abcdefgh1234' }]) {
    const h = harness();
    const r = await send(h, { token: 'token-a', action: 'drive-check', body });
    assert.notEqual(r.status, 200, JSON.stringify(body));
    assert.deepEqual(h.calls.fetch, []);
  }
  assert.doesNotMatch(SOURCE, /driveCheckOf|scanLibrary|fixLibrary|undoLibrary|action==='drive-check'/);
});

// 요청 #4954 07: 맞추기는 어긋난 자료만 DB 함수로 받는다. 부르는 토큰은 로그인한 본인 것, 함수가 없으면(404) 옛 길, 다른 실패는 멈춤(드라이브 고치기 0).
const MIRROR_SOURCE = SOURCE.replace("token=await workspaceDriveToken(admin,own,{fetch})}catch{return json({ok:false,code:'drive_not_connected'", "token='drive-token'}catch{return json({ok:false,code:'drive_not_connected'");
const M_LIB = 'libraryFolder0001', M_WS = 'a0000000-0000-4000-8000-000000000001', M_F = 'f0000000-0000-4000-8000-000000000001', M_D = 'd0000000-0000-4000-8000-000000000001';
async function mirrorRun({ rpc, list = {}, rest = () => null, state, changes }) {
  assert.notEqual(MIRROR_SOURCE, SOURCE, '토큰 자리만 시험용으로');
  const seen = { rpc: [], full: [], patch: [], auth: new Set() }; let handler = null;
  const out = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
  const folderMime = 'application/vnd.google-apps.folder';
  const files = [{ id: 'pairA00000000001', name: '가', mimeType: folderMime, parents: [M_LIB], ownedByMe: true }, { id: 'pairGone0000001', name: '지운 폴더', mimeType: folderMime, parents: [M_LIB], ownedByMe: true },
    { id: 'fileLoose000001', name: 'x.pdf', mimeType: 'application/pdf', parents: ['pairA00000000001'], ownedByMe: true }];
  const fetchMock = async (url, init = {}) => {
    const u = new URL(String(url)), path = u.pathname, method = init.method || 'GET';
    if (u.host === 'sb.example') {
      seen.auth.add(init.headers.Authorization);
      if (path.endsWith('/rpc/app_library_mirror_lock')) return out(true);
      if (path.endsWith('/rpc/app_library_trashed_drive_folders')) return out([{ id: 'x', drive_folder_id: 'pairGone0000001' }]);
      if (path.endsWith('/rpc/app_library_mirror_todo')) { const body = JSON.parse(init.body); seen.rpc.push(body); return rpc(body, out); }
      const special = rest(path.split('/').pop(), Number(u.searchParams.get('offset') || 0), Number(u.searchParams.get('limit') || 0), out); if (special) { seen.full.push(path.split('/').pop()); return special; }
      if (path.endsWith('/app_library_folders')) return out([{ id: M_F, parent_id: null, name: '가', sort_order: 1, drive_folder_id: 'pairA00000000001' }]);
      seen.full.push(path.split('/').pop());
      return out(path.endsWith('/app_documents') ? [{ id: M_D, file_id: 'fileLoose000001' }] : []);
    }
    assert.equal(u.host, 'www.googleapis.com');
    if (path.endsWith('/changes')) { (seen.changes ||= []).push(u.searchParams.get('pageToken')); return changes(out); }
    if (method === 'PATCH') { seen.patch.push([path.split('/').pop(), u.searchParams.get('addParents'), JSON.parse(init.body)]); return out({ id: 'ok' }); }
    if (u.searchParams.has('q')) {
      assert.match(u.searchParams.get('fields'), /nextPageToken,incompleteSearch,files\(/);
      if (list.broken) return new Response('<html>', { status: 200 });
      const q = u.searchParams.get('q');
      return out({ files: files.filter(f => q.includes(`'${f.parents[0]}'`)), incompleteSearch: list.incomplete === true, ...(list.endless ? { nextPageToken: 'more' } : {}) });
    }
    const one = files.find(f => f.id === path.split('/').pop()); if (one) return list.brokenGet ? new Response('<html>', { status: 200 }) : out(one); // 폴더 하나 묻기는 그 폴더의 진짜 자리
    return out({ id: path.split('/').pop(), name: '자료실', parents: ['root'], mimeType: folderMime, appProperties: { won_mirror: '1' } });
  };
  const rows = { app_workspace_members: [{ workspace_id: M_WS, role: 'owner' }], app_drive_settings: { library_folder_id: M_LIB, ...(state ? { library_drive_state: state } : {}) } };
  const client = { auth: { getUser: async token => AUTH[token] }, rpc: async fn => (fn === 'app_workspace_is_full' ? { data: true, error: null } : { data: null, error: { message: 'unexpected rpc ' + fn } }), from: t => { const b = { select: () => b, eq: () => b, limit: async () => ({ data: rows[t], error: null }), maybeSingle: async () => ({ data: rows[t], error: null }) }; return b; } };
  const Deno = { env: { get: k => ({ SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon' }[k]) }, serve: fn => { handler = fn; } };
  const quiet = { log: () => {}, error: () => {}, warn: () => {} };
  new Function('Deno', 'createClient', 'readMultipartForm', 'fetch', 'console', 'drivePlace', 'metaUrl', 'parsePlaceRequest', 'DriveFail', 'MIRROR_BUDGET_MS', 'mirrorLibrary', 'parseMirrorBody', 'gatherCandidates', 'gatherFolders', 'gatherIntoNewRoot', 'GatherError', 'parseGatherRequest', 'appPlaced', 'ChangesFail', 'parseDriveState', 'readChanges', MIRROR_SOURCE)(Deno, () => client, null, fetchMock, quiet, drivePlace, metaUrl, parsePlaceRequest, DriveFail, MIRROR_BUDGET_MS, mirrorLibrary, parseMirrorBody, gatherCandidates, gatherFolders, gatherIntoNewRoot, GatherError, parseGatherRequest, appPlaced, ChangesFail, parseDriveState, readChanges);
  const r = await send({ handler }, { token: 'token-a', action: 'drive-mirror', body: { mode: 'auto' } });
  assert.equal(r.status, 200); assert.deepEqual([...seen.auth], ['Bearer token-a'], '앱 표·함수는 늘 로그인한 본인 토큰');
  return { ...seen, body: r.body, moved: seen.patch.filter(p => p[1]).map(p => [p[0], p[1]]), trashed: seen.patch.filter(p => p[2].trashed === true).map(p => p[0]) };
}
const M_ANSWER = (b, out) => out({ todo: [{ d: M_D, f: 'fileLoose000001', folder: null, moved_at: null }], live: [], asked: Object.values(b.p_where).flat().length, asked_gone: b.p_gone_files.length });

test('workspace-drive drive-mirror 07: 어긋난 자료만 묻고(전부 읽기 0) 옮긴다. DB 함수가 아직 없으면 옛 길로 같은 결과', async () => {
  const less = await mirrorRun({ rpc: M_ANSWER });
  assert.deepEqual(less.full, []);
  const ask = { p_workspace: M_WS, p_library: M_LIB, p_where: { pairA00000000001: ['fileLoose000001'] }, p_pairs: { [M_F]: 'pairA00000000001' }, p_gone_files: [] };
  assert.deepEqual(less.rpc, [ask, ask], '한 번 묻고, 옮기기 바로 앞에서 그 자료 하나만 다시');
  assert.deepEqual([less.moved, less.trashed], [[['fileLoose000001', M_LIB]], ['pairGone0000001']]);
  const old = await mirrorRun({ rpc: (b, out) => out({ code: 'PGRST202' }, 404) });
  assert.deepEqual(old.full.sort(), ['app_documents', 'app_library_folder_items']);
  assert.deepEqual([old.body, old.moved, old.trashed], [less.body, less.moved, less.trashed]);
});

test('LIBTWO workspace-drive drive-mirror: 아직 반영하지 않은 드라이브 쪽 일은 덮지 않는다(자리는 읽기만), 구글이 자리를 더 안 받으면 전처럼, 못 읽으면 멈춤', async () => {
  const state = { cursor: 'token-1' }, change = (id, file) => ({ fileId: id, removed: false, time: '2026-12-30T00:00:00Z', file: { id, trashed: false, ...file } });
  const answer = (...list) => out => out({ changes: list, newStartPageToken: 'token-2' });
  const moved = await mirrorRun({ rpc: M_ANSWER, state, changes: answer(change('fileLoose000001', { parents: ['pairA00000000001'] })) });
  assert.deepEqual([moved.moved, moved.trashed, moved.body.drive_wins, moved.changes], [[], ['pairGone0000001'], 1, ['token-1']]);
  const mine = await mirrorRun({ rpc: M_ANSWER, state, changes: answer(change('fileLoose000001', { parents: ['pairA00000000001'], appProperties: { won_p: 'pairA00000000001' } })) });
  assert.deepEqual(mine.moved, [['fileLoose000001', M_LIB]], '앱이 놓은 자리면 사람이 옮긴 것이 아님');
  const back = await mirrorRun({ rpc: M_ANSWER, state, changes: answer(change('pairGone0000001', { parents: [M_LIB] })) });
  assert.deepEqual([back.trashed, back.body.trash_kept], [[], 1], '사람이 드라이브 휴지통에서 꺼낸 폴더');
  const reset = await mirrorRun({ rpc: M_ANSWER, state, changes: out => out({}, 410) });
  assert.deepEqual([reset.moved, reset.trashed], [[['fileLoose000001', M_LIB]], ['pairGone0000001']]);
  const down = await mirrorRun({ rpc: M_ANSWER, state, changes: out => out({}, 500) });
  assert.deepEqual([down.moved, down.trashed, down.body.pending > 0], [[], [], true]);
});

test('workspace-drive drive-mirror 07 반례: 권한 잃음·시간 초과·빈 답이면 옮기기·휴지통 0, 드라이브 목록이 덜 와도 옮기기·휴지통 0', async () => {
  const bad = { '권한 잃음': (b, out) => out({ code: '42501' }, 403), '로그인 끝남': (b, out) => out({}, 401), '서버 오류': (b, out) => out({}, 500), '빈 목록': (b, out) => out([]), 'null': (b, out) => out(null), '빈 묶음': (b, out) => out({}),
    '시간 초과': () => { throw new DOMException('timeout', 'TimeoutError'); } };
  for (const [name, rpc] of Object.entries(bad)) {
    const r = await mirrorRun({ rpc });
    assert.deepEqual([r.body.ok, r.patch, r.full], [false, [], []], name);
  }
  for (const list of [{ incomplete: true }, { endless: true }, { broken: true }, { broken: true, brokenGet: true }]) {
    const r = await mirrorRun({ rpc: M_ANSWER, list });
    assert.deepEqual([r.moved, r.trashed], [[], []], JSON.stringify(list));
  }
});

test('workspace-drive drive-mirror 07 반례: 1,000줄 상한에 잘린 목록은 끝까지 이어 읽고, 가운데 쪽이 실패하거나 목록이 아니면 옮기기·휴지통 0', async () => {
  const missing = (b, out) => out({ code: 'PGRST202' }, 404); // DB 함수가 아직 없는 옛 길 — 연결 줄을 덜 읽으면 '폴더 밖'으로 보여 맨 위로 옮겨질 자리
  const filler = Array.from({ length: 1000 }, (_, i) => ({ document_id: 'c0000000-0000-4000-8000-' + String(i).padStart(12, '0'), folder_id: M_F, moved_at: null }));
  const items = second => (table, offset, limit, out) => { if (table !== 'app_library_folder_items') return null; assert.equal(limit, 1000); return offset === 0 ? out(filler) : second(out); };
  const whole = await mirrorRun({ rpc: missing, rest: items(out => out([{ document_id: M_D, folder_id: M_F, moved_at: null }])) });
  assert.deepEqual([whole.body.ok, whole.moved], [true, []], '둘째 쪽에 있는 연결 줄까지 읽어 제자리로 본다');
  for (const second of [out => out({}, 500), out => out({}), out => out(null), () => { throw new DOMException('timeout', 'TimeoutError'); }]) {
    const r = await mirrorRun({ rpc: missing, rest: items(second) });
    assert.deepEqual([r.body.ok, r.patch], [false, []], String(second));
  }
  // 폴더 목록의 둘째 쪽 실패(새 길): 함수에 묻기도 전에 멈춘다.
  const folders = Array.from({ length: 1000 }, (_, i) => ({ id: 'f0000000-0000-4000-9000-' + String(i).padStart(12, '0'), parent_id: null, name: 'n' + i, sort_order: i, drive_folder_id: null }));
  const r = await mirrorRun({ rpc: M_ANSWER, rest: (table, offset, limit, out) => table !== 'app_library_folders' ? null : offset === 0 ? out(folders) : out({}, 500) });
  assert.deepEqual([r.body.ok, r.patch, r.rpc], [false, [], []]);
});
