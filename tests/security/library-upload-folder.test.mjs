import test from 'node:test';
import assert from 'node:assert/strict';
import { fileNameTitle, isMeaninglessName } from '../../supabase/functions/_shared/library-file-name.mjs';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { withEdgeShared } from './helpers/edge-shared.mjs';
import { fileIntoFolder, folderWish, readUploadFolder, uploadParents } from '../../supabase/functions/_shared/upload-folder.mjs';
const { readMultipartForm } = await import('../../supabase/functions/_shared/multipart.ts');
const { AI_REASONING_TOKEN_HEADROOM, DEFAULT_AI_MODEL, withReasoning } = await import('../../supabase/functions/_shared/ai-model.ts');
const { outputText } = await import('../../supabase/functions/_shared/openai-responses.ts');
const { createAiUsageMeter, recordAiDailyUsage } = await import('../../supabase/functions/_shared/ai-daily-usage.mjs');
const { assertAiUserCap } = await import('../../supabase/functions/_shared/ai-user-cap.mjs');

// 요청 #3838 LB4(사용자 결정 2026-12-09 13:58): 주간 보고 한글 내보내기는 처음부터 업무 자료의 정해진 폴더(짝 드라이브 폴더)에 만든다.
// 실제 library-files 처리기를 가짜 Supabase(서버 키·내 로그인 토큰 둘)·가짜 Google Drive로 돌린다. 네트워크 없음. 이름은 지어낸 것.
// 내 로그인 토큰 쪽 가짜 DB는 owner RLS처럼 내 작업공간 줄만 보인다 — 남의 폴더 id를 보내면 '없음'(거절).
const SOURCE = stripTypeScriptTypes(
  withEdgeShared(readFileSync(new URL('../../supabase/functions/library-files/index.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, ''),
  { mode: 'strip' }
);
const WS = '10000000-0000-4000-8000-000000000001', OTHER_WS = '10000000-0000-4000-8000-000000000002';
const MINE = '30000000-0000-4000-8000-000000000001', BARE = '30000000-0000-4000-8000-000000000002';
const TRASHED = '30000000-0000-4000-8000-000000000003', THEIRS = '30000000-0000-4000-8000-000000000004', RECEIVE = '30000000-0000-4000-8000-000000000005';
const DOC = 'e0000000-0000-4000-8000-000000000001';
const PAIR = 'drivePairFolder0001';
const baseFolders = () => [
  { id: MINE, workspace_id: WS, drive_folder_id: PAIR, deleted_at: null },
  { id: BARE, workspace_id: WS, drive_folder_id: null, deleted_at: null },
  { id: TRASHED, workspace_id: WS, drive_folder_id: 'driveTrashedFolder01', deleted_at: '2026-12-01T00:00:00Z' },
  { id: THEIRS, workspace_id: OTHER_WS, drive_folder_id: 'driveTheirFolder0001', deleted_at: null },
  { id: RECEIVE, workspace_id: WS, drive_folder_id: 'driveReceiveFolder01', deleted_at: null }
];

// 내 로그인 토큰 클라이언트(owner RLS 흉내: workspace_id가 내 것인 줄만 보이고 쓸 수 있다).
function userDb({ folders, items }) {
  const writes = [];
  const from = table => {
    const rows = () => (table === 'app_library_folders' ? folders : items).filter(r => r.workspace_id === WS);
    const b = { _f: [], _op: 'select', _val: null,
      select() { return b; }, eq(k, v) { b._f.push([k, v]); return b; }, is(k, v) { b._f.push([k, v]); return b; },
      update(v) { b._op = 'update'; b._val = v; return b; }, insert(v) { b._op = 'insert'; b._val = v; return b; },
      maybeSingle: async () => ({ data: pick()[0] ?? null, error: null }),
      then(res, rej) { return Promise.resolve(run()).then(res, rej); } };
    const pick = () => rows().filter(r => b._f.every(([k, v]) => (r[k] ?? null) === v));
    const run = () => {
      if (b._op === 'update') { const hit = pick(); hit.forEach(r => Object.assign(r, b._val)); writes.push(['update', table, b._val]); return { data: hit.map(r => ({ ...r })), error: null }; }
      if (b._op === 'insert') {
        if (b._val.workspace_id !== WS) return { data: null, error: { code: '42501' } };
        if (items.some(r => r.document_id === b._val.document_id)) return { data: null, error: { code: '23505' } };
        items.push({ ...b._val }); writes.push(['insert', table, b._val]); return { data: [{ ...b._val }], error: null };
      }
      return { data: pick(), error: null };
    };
    return b;
  };
  return { from, writes };
}

function harness({ folders = baseFolders(), items = [], receiveFirst = null, pairFails = false, doc = null } = {}) {
  const calls = { fetch: [], parents: [], inserts: [], errors: [] };
  const user = userDb({ folders, items });
  const query = result => { const b = { select: () => b, eq: () => b, neq: () => b, is: () => b, in: () => b,
    insert: p => { b.inserted = p; return b; }, update: p => { b.updated = p; return b; }, upsert: async () => ({ error: null }),
    maybeSingle: async () => result(b), single: async () => result(b), then: (res, rej) => Promise.resolve(result(b)).then(res, rej) }; return b; };
  const docRow = doc || { id: DOC, workspace_id: WS, file_id: 'oldDriveFile', file_name: '주간보고_20261207_가상.hwp', mime_type: 'application/x-hwp', file_size: 1, drive_url: 'x', previous_files: [] };
  const tables = {
    app_workspace_members: () => ({ data: { workspace_id: WS, role: 'owner' } }),
    app_spaces: () => ({ data: [] }),
    public_policy_drive_config: () => ({ data: { google_client_id: 'c', google_client_secret: 's' }, error: null }),
    app_drive_connections: () => ({ data: { google_refresh_token: 'r' }, error: null }),
    app_drive_settings: () => ({ data: { library_folder_id: 'libraryTopFolder01', root_folder_id: 'rootFolder0000001' } }),
    app_ai_workspace_settings: () => ({ data: null }),
    app_ai_daily_usage: () => ({ data: null, error: null }),
    app_documents: b => {
      if (b.inserted) {
        calls.inserts.push(b.inserted);
        // 받는 폴더 넣기 뒤 트리거 흉내: 새 자료가 먼저 받는 폴더 줄을 얻는다.
        if (receiveFirst) items.push({ document_id: DOC, folder_id: receiveFirst, workspace_id: WS });
        return { data: { id: DOC, ...b.inserted }, error: null };
      }
      if (b.updated) return { data: [{ ...docRow, ...b.updated }], error: null };
      return { data: { ...docRow }, error: null };
    }
  };
  const admin = { auth: { getUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }) },
    rpc: async fn => fn === 'app_workspace_is_full' ? { data: true, error: null } /* 이슈 #5071: 전체 기능 작업공간 */ : ({ data: { month: '2026-12', exempt: true, cap_krw: 0, openai_input_tokens: 0, openai_output_tokens: 0, gemini: [] }, error: null }),
    from: t => query(b => { if (!tables[t]) throw new Error('unexpected admin table ' + t); return tables[t](b); }) };
  const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
  const fetchMock = async (url, init = {}) => {
    const href = String(url), method = init.method || 'GET';
    calls.fetch.push(`${method} ${href}`);
    if (href.startsWith('https://oauth2.googleapis.com/token')) return json({ access_token: 'drive-token' });
    if (href.startsWith('https://www.googleapis.com/upload/drive/v3/files')) {
      const parent = JSON.parse(init.body).parents[0]; calls.parents.push(parent);
      if (pairFails && parent === PAIR) return new Response('{"error":{}}', { status: 404 });
      return new Response('{}', { status: 200, headers: { location: 'https://upload.example/session-1' } });
    }
    if (href === 'https://upload.example/session-1') return json({ id: 'newDriveFile0001', webViewLink: 'https://drive.example/new' });
    throw new Error('unexpected fetch ' + href);
  };
  let handler = null;
  const Deno = { env: { get: key => ({ SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'service', SUPABASE_ANON_KEY: 'anon', OPENAI_API_KEY: '' }[key]) }, serve: fn => { handler = fn; } };
  const createClient = (_url, key) => (key === 'anon' ? user : admin);
  const quietConsole = { ...console, error: (...a) => calls.errors.push(a), warn: () => {}, log: () => {} };
  new Function('Deno', 'createClient', 'HwpxReader', 'hwpToText', 'readMultipartForm', 'AI_REASONING_TOKEN_HEADROOM', 'DEFAULT_AI_MODEL', 'outputText', 'withReasoning', 'fetch', 'console', 'fileNameTitle', 'isMeaninglessName', 'createAiUsageMeter', 'recordAiDailyUsage', 'assertAiUserCap', SOURCE)(
    Deno, createClient, class {}, async () => '', readMultipartForm, AI_REASONING_TOKEN_HEADROOM, DEFAULT_AI_MODEL, outputText, withReasoning, fetchMock, quietConsole, fileNameTitle, isMeaninglessName, createAiUsageMeter, recordAiDailyUsage, assertAiUserCap);
  return { handler, calls, items, user };
}
async function send(h, fields = {}) {
  const form = new FormData();
  form.append('file', new File(['한글'], '주간보고_20261207_가상.hwp', { type: 'application/x-hwp' }));
  form.append('title', '주간보고 20261207 가상'); form.append('category', '주간보고›개인 확정본');
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  const r = await h.handler(new Request('https://sb.example/functions/v1/library-files', { method: 'POST', headers: { Authorization: 'Bearer user-token' }, body: form }));
  return { status: r.status, body: await r.json() };
}
const itemsOf = h => h.items.filter(r => r.document_id === DOC);

test('폴더를 정한 사람: 처음부터 그 폴더의 짝 드라이브 폴더에 만들고, 업무 자료에는 그 폴더에 한 번만', async () => {
  const h = harness();
  const { status, body } = await send(h, { folder_id: MINE });
  assert.equal(status, 200);
  assert.equal(body.folder_id, MINE);
  assert.deepEqual(h.calls.parents, [PAIR], '자료실 맨 위가 아니라 짝 드라이브 폴더에');
  assert.deepEqual(itemsOf(h).map(r => r.folder_id), [MINE]);
  assert.equal(h.calls.inserts.length, 1, '자료 행 하나');
});

test('받는 폴더 트리거가 먼저 넣은 줄은 그 자리에서 정한 폴더로 바꾼다(줄은 하나)', async () => {
  const h = harness({ receiveFirst: RECEIVE });
  const { body } = await send(h, { folder_id: MINE });
  assert.equal(body.folder_id, MINE);
  assert.deepEqual(itemsOf(h).map(r => r.folder_id), [MINE]);
  assert.deepEqual(h.user.writes.map(w => w[0]), ['update']);
});

test('폴더를 정하지 않은 사람: 지금처럼 자료실 맨 위, 폴더 연결은 쓰지 않는다', async () => {
  const h = harness();
  const { status, body } = await send(h);
  assert.equal(status, 200);
  assert.equal(body.folder_id, null);
  assert.deepEqual(h.calls.parents, ['libraryTopFolder01']);
  assert.deepEqual(h.user.writes, []);
});

test('남의 폴더·휴지통 폴더·없는 폴더·잘못된 값은 드라이브·자료 행 전에 거절', async () => {
  for (const [id, st, code] of [[THEIRS, 404, 'folder_not_found'], [TRASHED, 404, 'folder_not_found'], ['30000000-0000-4000-8000-0000000000ff', 404, 'folder_not_found'], ['not-a-folder', 400, 'folder_invalid']]) {
    const h = harness();
    const { status, body } = await send(h, { folder_id: id });
    assert.equal(status, st, id); assert.equal(body.code, code, id);
    assert.equal(h.calls.fetch.length, 0, '드라이브 요청 없음');
    assert.equal(h.calls.inserts.length, 0, '자료 행 없음');
    assert.deepEqual(h.user.writes, []);
  }
});

test('짝 드라이브 폴더가 아직 없거나 거절되면 자료실 맨 위에 만들고 폴더 연결은 그대로', async () => {
  const bare = harness();
  assert.equal((await send(bare, { folder_id: BARE })).body.folder_id, BARE);
  assert.deepEqual(bare.calls.parents, ['libraryTopFolder01']);
  const gone = harness({ pairFails: true });
  const { status, body } = await send(gone, { folder_id: MINE });
  assert.equal(status, 200); assert.equal(body.folder_id, MINE);
  assert.deepEqual(gone.calls.parents, [PAIR, 'libraryTopFolder01']);
});

test('같은 주 다시 확정(교체): 새 판은 자료가 든 폴더의 짝 드라이브 폴더에 — 옛 판이 맨 위에 남지 않게', async () => {
  const h = harness({ items: [{ document_id: DOC, folder_id: MINE, workspace_id: WS }] });
  const form = new FormData();
  form.append('file', new File(['새 판'], '주간보고_20261207_가상.hwp', { type: 'application/x-hwp' }));
  form.append('replace_document_id', DOC);
  const r = await h.handler(new Request('https://sb.example/functions/v1/library-files', { method: 'POST', headers: { Authorization: 'Bearer user-token' }, body: form }));
  assert.equal(r.status, 200);
  assert.deepEqual(h.calls.parents, [PAIR]);
  const outside = harness();
  const form2 = new FormData();
  form2.append('file', new File(['새 판'], 'a.hwp', { type: 'application/x-hwp' })); form2.append('replace_document_id', DOC);
  await outside.handler(new Request('https://sb.example/functions/v1/library-files', { method: 'POST', headers: { Authorization: 'Bearer user-token' }, body: form2 }));
  assert.deepEqual(outside.calls.parents, ['libraryTopFolder01'], '폴더 밖 자료는 지금처럼');
});

test('folder_id는 다른 자료실 길과 같이 오면 거절, 규칙 도우미', async () => {
  const form = f => { const x = new FormData(); for (const [k, v] of Object.entries(f)) x.append(k, v); return x; };
  assert.deepEqual(folderWish(form({})), { ok: true, id: null });
  assert.deepEqual(folderWish(form({ folder_id: MINE })), { ok: true, id: MINE });
  for (const extra of ['receive', 'mode', 'replace_document_id', 'meeting_id']) assert.equal(folderWish(form({ folder_id: MINE, [extra]: 'x' })).ok, false, extra);
  assert.deepEqual(uploadParents(PAIR, 'top0000000001'), [PAIR, 'top0000000001']);
  assert.deepEqual(uploadParents(null, 'top0000000001'), ['top0000000001']);
  assert.deepEqual(await readUploadFolder(undefined, WS, MINE), { status: 'error' });
  assert.equal(await fileIntoFolder(undefined, { workspaceId: WS, documentId: DOC, folderId: MINE }), false);
});
