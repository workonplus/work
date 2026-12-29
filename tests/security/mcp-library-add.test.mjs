// 업무 자료에 바로 올리기(설계 docs/design/mcp-claude-write.md 15절). 모의 응답만(운영·Google·Supabase 접속 없음, 지어낸 자료).
// 지키는 것: 같은 열쇠를 basket-files 첨부 길 하나에만, 위임 열쇠만, DB 확인 전 서버 키·Drive 요청 0건, 내 소유 파일만, 자료실 폴더로만,
//   저장이 거절되면 올린 파일 지움, 이미 있는 자료면 Drive에 손대지 않음, 화면 올리기 함수(library-files)는 위임 열쇠를 계속 거절.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createHandler, LIBRARY_TOOLS, ATTACH_LIMITS, WRITE_RULE, validateArguments } from '../../supabase/functions/mcp-read/core.mjs';

const SB = 'https://synthetic.supabase.test';
const USER = '50000000-0000-4000-8000-000000000001', WS = '10000000-0000-4000-8000-000000000001';
const DOC = '20000000-0000-4000-8000-000000000001', LOG = '60000000-0000-4000-8000-000000000001', FID = '30000000-0000-4000-8000-000000000001';
const VERSION = '2026-12-29T01:00:00.123456+00:00';
const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const DELEGATED = `${b64u({ alg: 'none' })}.${b64u({ sub: USER, client_id: 'claude-synthetic', role: 'authenticated' })}.signature-part-xx`;
const LOGIN = `${b64u({ alg: 'none' })}.${b64u({ sub: USER, role: 'authenticated' })}.signature-part-xx`;
const env = { supabaseUrl: SB, anonKey: 'public-anon', resourceUrl: `${SB}/functions/v1/mcp-read` };
const fileArgs = (extra = {}) => ({ file_name: '가상_표.csv', mime_type: 'text/csv', content_base64: Buffer.from('a,b').toString('base64'), ...extra });
const SRC = '1SourceFileOwnedByMe0', LIB = 'library-folder-id', PAIR = 'paired-folder-id-1', FOLDER = 'application/vnd.google-apps.folder';

async function callEntry(name, args, answer) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith('/oauth/userinfo')) return new Response(JSON.stringify({ sub: USER }));
    calls.push({ url, init });
    return new Response(JSON.stringify(answer.body), { status: answer.status || 200 });
  };
  const res = await createHandler({ env, fetchImpl })(new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${DELEGATED}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }));
  return { status: res.status, calls, result: res.status === 200 ? (await res.json()).result : null };
}

test('mcp-read: 도구 둘은 쓰기 규칙·고정 입력, 드라이브 길을 먼저 권한다', () => {
  assert.deepEqual(LIBRARY_TOOLS.map((t) => t.name), ['library_add_drive_file', 'library_add_file']);
  for (const t of LIBRARY_TOOLS) {
    assert.ok(t.description.includes(WRITE_RULE)); assert.equal(t.inputSchema.additionalProperties, false);
    for (const key of Object.keys(t.inputSchema.properties)) assert.doesNotMatch(key, /workspace|user|url/i);
  }
  const [drive, direct] = LIBRARY_TOOLS;
  assert.equal(validateArguments(drive, { drive_file_id: SRC, folder: '가상 폴더 › 아래' }), null);
  assert.equal(validateArguments(drive, { drive_file_id: SRC, workspace_id: WS }), 'unknown argument: workspace_id');
  assert.equal(validateArguments(direct, fileArgs({ content_base64: '***!' })), 'content_base64 format');
});

test('mcp-read: 같은 열쇠를 첨부 길 하나에만 넘기고 결과 글의 숨은 글자를 지운다', async () => {
  const got = await callEntry('library_add_drive_file', { drive_file_id: SRC, folder: '가상' }, { body: { ok: true, result: { ok: true, kind: 'document', id: DOC, version: VERSION, action: 'create', again: false, title: '가\u202e상', file_name: 'a.pdf', folder: '가상', secret: 'x' } } });
  assert.equal(got.calls.length, 1); assert.equal(got.calls[0].url, `${SB}/functions/v1/basket-files?action=mcp-attach`);
  assert.equal(got.calls[0].init.headers.Authorization, `Bearer ${DELEGATED}`); assert.equal(got.calls[0].init.headers.apikey, 'public-anon');
  assert.deepEqual(JSON.parse(got.calls[0].init.body), { tool: 'web2_library_add_drive_file', arguments: { drive_file_id: SRC, folder: '가상' } });
  assert.deepEqual(got.result.structuredContent.result, { ok: true, kind: 'document', id: DOC, version: VERSION, action: 'create', title: '가상', file_name: 'a.pdf', folder: '가상' });
  assert.equal(got.result.structuredContent.untrusted_text, true);
  const again = await callEntry('library_add_file', fileArgs(), { body: { ok: true, result: { ok: true, kind: 'document', id: DOC, action: 'none', again: true } } });
  assert.match(again.result.structuredContent.note, /이미 업무 자료에 있는/);
});

test('mcp-read: 거절 코드는 자료실 말로, 큰 몸통은 직접 올리기만', async () => {
  for (const code of ['FOLDER_NOT_FOUND', 'AMBIGUOUS', 'NOT_FOUND', 'DRIVE_NOT_READY', 'TOO_LARGE', 'RATE_LIMITED', 'WRITE_OFF', 'NOT_OWNED', 'BAD_FILE', 'NOT_ALLOWED', 'DISCONNECTED']) {
    const { result } = await callEntry('library_add_drive_file', { drive_file_id: SRC }, { status: 403, body: { ok: false, code } });
    assert.equal(result.isError, true); assert.match(result.content[0].text, new RegExp(`^${code}:`));
    if (code === 'FOLDER_NOT_FOUND') assert.match(result.content[0].text, /폴더가 없습니다/);
  }
  const big = Buffer.alloc(300 * 1024, 7).toString('base64');
  assert.equal((await callEntry('library_add_file', fileArgs({ content_base64: big }), { body: { ok: true, result: {} } })).status, 200);
  assert.equal((await callEntry('library_add_drive_file', { drive_file_id: SRC, title: 'a'.repeat(70 * 1024) }, { body: {} })).status, 413);
});

// ------------------------------------------------------------- basket-files ----
function harness({ check = { status: 200, body: { again: false, log_id: LOG, folder: null } }, source = {}, commit = null, member = { workspace_id: WS, role: 'owner' }, folders = {}, reread = null } = {}) {
  const files = new Map([
    [LIB, { id: LIB, mimeType: FOLDER, ownedByMe: true, trashed: false }], [PAIR, { id: PAIR, mimeType: FOLDER, ownedByMe: true, trashed: false }],
    [SRC, { id: SRC, name: '보고_가상.pdf', mimeType: 'application/pdf', size: '2048', ownedByMe: true, trashed: false, ...source }],
  ]);
  for (const [id, f] of Object.entries(folders)) f === null ? files.delete(id) : files.set(id, { ...files.get(id), ...f });
  const calls = { check: [], drive: [], uploads: [], copies: [], deleted: [], renamed: [], admin: [], rpc: [] };
  const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });
  const fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method || 'GET', last = decodeURIComponent(u.pathname.split('/').at(-1));
    if (u.pathname === '/auth/v1/oauth/userinfo') return json({ sub: USER });
    if (u.pathname === '/rest/v1/rpc/app_mcp_write') { calls.check.push({ headers: init.headers, body: JSON.parse(init.body) }); return json(check.body, check.status); }
    if (u.hostname.endsWith('supabase.test')) throw new Error('unexpected ' + u.pathname);
    calls.drive.push(`${method} ${u.pathname}`);
    if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'synthetic-drive-token' });
    if (last === 'copy') { calls.copies.push(JSON.parse(init.body)); return json({ id: 'copy-of-file-1' }); }
    if (u.pathname === '/upload/drive/v3/files') { calls.uploads.push(JSON.parse(init.body)); return new Response('{}', { headers: { location: 'https://www.googleapis.com/upload-session/1' } }); }
    if (u.pathname.startsWith('/upload-session/')) return json({ id: 'uploaded-file-1' });
    if (method === 'DELETE') { calls.deleted.push(last); return new Response(null, { status: 204 }); }
    if (method === 'PATCH') { calls.renamed.push([last, JSON.parse(init.body)]); return json({ id: last }); }
    return files.has(last) ? json(files.get(last)) : json({}, 404);
  };
  const admin = {
    auth: { getUser: async () => ({ data: {}, error: null }) },
    rpc: async (fn, args) => { calls.rpc.push({ fn, args }); return commit || { data: { id: DOC, title: args.p_title, file_name: args.p_file.file_name, version: VERSION, folder: null }, error: null }; },
    from: (table) => {
      calls.admin.push(table);
      const b = { select: () => b, eq: () => b, is: () => b, maybeSingle: async () => {
        if (table === 'app_workspace_members') return { data: member, error: null };
        if (table === 'public_policy_drive_config') return { data: { google_client_id: 'c', google_client_secret: 's' }, error: null };
        if (table === 'app_drive_connections') return { data: { google_refresh_token: 'r' }, error: null };
        if (table === 'app_drive_settings') return { data: { library_folder_id: LIB }, error: null };
        if (table === 'app_documents') return { data: reread, error: null };
        throw new Error('unexpected table ' + table);
      } };
      b.single = b.maybeSingle; return b;
    },
  };
  return { admin, fetch, calls };
}
async function add(h, tool = 'web2_library_add_drive_file', args = { drive_file_id: SRC }, token = DELEGATED) {
  const { createBasketHandler } = await import('../../supabase/functions/basket-files/handler.ts');
  const res = await createBasketHandler(h.admin, { fetch: h.fetch, log: () => {}, env: { supabaseUrl: SB, anonKey: 'public-anon' } })(new Request(`${SB}/functions/v1/basket-files?action=mcp-attach`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ tool, arguments: args }) }));
  return { status: res.status, body: await res.json() };
}
const untouched = (h) => { assert.deepEqual(h.calls.admin, []); assert.deepEqual(h.calls.drive, []); assert.deepEqual(h.calls.rpc, []); };

test('basket-files: 일반 로그인 열쇠·틀린 입력은 DB 확인 전에, DB 거절은 서버 키·Drive 전에 멈춘다', async () => {
  const login = harness(); assert.equal((await add(login, undefined, undefined, LOGIN)).status, 401); untouched(login); assert.equal(login.calls.check.length, 0);
  for (const [tool, args] of [['web2_library_add_drive_file', { drive_file_id: '../x' }], ['web2_library_add_drive_file', { drive_file_id: SRC, workspace_id: WS }], ['web2_library_add_drive_file', { drive_file_id: SRC, folder: '' }],
    ['web2_library_add_file', fileArgs({ file_name: 'a/b.csv' })], ['web2_library_add_file', fileArgs({ content_base64: '***' })], ['web2_library_add_file', fileArgs({ mime_type: 'x' })], ['web2_library_add_x', {}]]) {
    const h = harness(); assert.equal((await add(h, tool, args)).body.code, 'BAD_INPUT'); untouched(h); assert.equal(h.calls.check.length, 0);
  }
  const big = harness(); assert.equal((await add(big, 'web2_library_add_file', fileArgs({ content_base64: Buffer.alloc(ATTACH_LIMITS.fileBytes + 1, 1).toString('base64') }))).body.code, 'TOO_LARGE'); untouched(big);
  for (const code of ['NOT_ALLOWED', 'WRITE_OFF', 'DISCONNECTED', 'FOLDER_NOT_FOUND', 'AMBIGUOUS', 'RATE_LIMITED']) {
    const h = harness({ check: { status: 403, body: { message: code } } }); assert.equal((await add(h)).body.code, code); untouched(h);
    assert.equal(h.calls.check[0].headers.Authorization, `Bearer ${DELEGATED}`);
  }
});

test('basket-files: 드라이브 파일은 자료실로 복사하고 원본은 읽기만, 짝 폴더가 먼저', async () => {
  const h = harness({ check: { status: 200, body: { again: false, log_id: LOG, folder: { id: FID, path: '가상', drive_folder_id: PAIR } } } });
  const r = await add(h, 'web2_library_add_drive_file', { drive_file_id: SRC, folder: '가상' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.result.id, DOC); assert.equal(r.body.result.action, 'create');
  assert.deepEqual(h.calls.check[0].body, { p_tool: 'web2_library_add_drive_file', p_args: { source: 'drive:' + SRC, folder: '가상' } });
  assert.deepEqual(h.calls.copies, [{ name: '보고_가상.pdf', parents: [PAIR] }]);
  assert.deepEqual(h.calls.rpc, [{ fn: 'app_mcp_library_commit', args: { p_log_id: LOG, p_user_id: USER, p_folder_id: FID, p_title: '보고 가상',
    p_file: { drive_file_id: 'copy-of-file-1', file_name: '보고_가상.pdf', mime_type: 'application/pdf', size_bytes: 2048, source: 'drive:' + SRC } } }]);
  assert.deepEqual(h.calls.drive.filter((c) => c.includes(SRC)), [`GET /drive/v3/files/${SRC}`, `POST /drive/v3/files/${SRC}/copy`]);
  // 짝 폴더가 없어졌으면 자료실 맨 위로. 자료실 폴더도 못 쓰면(남의 것·휴지통) 올리지 않는다.
  const gone = harness({ check: { status: 200, body: { again: false, log_id: LOG, folder: { id: FID, drive_folder_id: PAIR } } }, folders: { [PAIR]: null } });
  await add(gone, 'web2_library_add_drive_file', { drive_file_id: SRC, folder: '가상' }); assert.deepEqual(gone.calls.copies[0].parents, [LIB]);
  for (const bad of [{ ownedByMe: false }, { trashed: true }, null]) { const x = harness({ folders: { [LIB]: bad } }); assert.equal((await add(x)).body.code, 'DRIVE_NOT_READY'); assert.deepEqual(x.calls.copies, []); assert.deepEqual(x.calls.rpc, []); }
});

test('basket-files: 직접 올리기는 내용 지문을 보내고, 번호가 붙으면 드라이브 이름도 맞춘다', async () => {
  const h = harness({ commit: { data: { id: DOC, title: 't', file_name: '가상_표 (2).csv', version: VERSION, folder: null }, error: null } });
  const r = await add(h, 'web2_library_add_file', fileArgs({ title: '가상 표' }));
  assert.equal(r.body.result.file_name, '가상_표 (2).csv');
  assert.deepEqual(h.calls.check[0].body.p_args, { source: 'sha256:' + createHash('sha256').update('a,b').digest('hex'), title: '가상 표', file_name: '가상_표.csv', mime_type: 'text/csv', size_bytes: 3 });
  assert.deepEqual(h.calls.uploads.map((u) => u.parents), [[LIB]]); assert.equal(h.calls.rpc[0].args.p_title, '가상 표');
  assert.deepEqual(h.calls.renamed, [['uploaded-file-1', { name: '가상_표 (2).csv' }]]);
});

test('basket-files: 이미 있는 자료면 Drive에 손대지 않는다', async () => {
  const h = harness({ check: { status: 200, body: { again: true, document: { id: DOC, title: 't', file_name: 'a.pdf', version: VERSION, folder: '가상' } } } });
  const r = await add(h); assert.equal(r.body.result.again, true); assert.equal(r.body.result.action, 'none'); untouched(h);
});

test('basket-files: 남의 파일·공유 드라이브·폴더·Google 문서·없는 파일·100 MB 넘음은 복사 0건', async () => {
  for (const [source, code] of [[{ ownedByMe: false }, 'NOT_OWNED'], [{ driveId: 'shared-drive-1' }, 'NOT_OWNED'], [{ mimeType: FOLDER }, 'BAD_FILE'], [{ mimeType: 'application/vnd.google-apps.document' }, 'BAD_FILE'],
    [{ trashed: true }, 'NOT_FOUND'], [{ size: String(100 * 1024 * 1024 + 1) }, 'TOO_LARGE']]) {
    const h = harness({ source }); assert.equal((await add(h)).body.code, code); assert.deepEqual(h.calls.copies, []); assert.deepEqual(h.calls.rpc, []);
  }
  assert.equal((await add(harness(), undefined, { drive_file_id: '1NoSuchFileForThisUser' })).body.code, 'NOT_FOUND');
});

test('basket-files: 저장이 거절되면 올린 파일을 지우고, 결과를 모르면 다시 읽어 판단한다', async () => {
  const no = harness({ commit: { data: null, error: { code: 'PT403', message: 'WRITE_OFF' } } });
  assert.equal((await add(no)).body.code, 'WRITE_OFF'); assert.deepEqual(no.calls.deleted, ['copy-of-file-1']);
  const lost = { data: null, error: { code: '', message: 'fetch failed' } };
  const saved = harness({ commit: lost, reread: { id: DOC, title: 't', file_name: 'a.pdf', updated_at: VERSION } });
  assert.equal((await add(saved)).body.result.id, DOC); assert.deepEqual(saved.calls.deleted, []);
  const unknown = harness({ commit: lost }); assert.equal((await add(unknown)).status, 503); assert.deepEqual(unknown.calls.deleted, []);
  const member = harness({ member: { workspace_id: WS, role: 'member' } }); assert.equal((await add(member)).body.code, 'NOT_ALLOWED'); assert.deepEqual(member.calls.drive, []);
});

test('화면 올리기 함수는 위임 열쇠를 계속 거절하고, DB는 저장 함수를 서버 키에만 연다', () => {
  assert.match(readFileSync(new URL('../../supabase/functions/library-files/index.ts', import.meta.url), 'utf8'), /delegated-token-guard|isDelegatedToken/);
  const sql = readFileSync(new URL('../../supabase/migrations/20270110000000_mcp_library_add.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /revoke all on function public\.app_mcp_library_commit\([^)]*\) from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create (table|policy)|disable row level|grant [^;]* to (anon|public)/i);
  assert.equal((sql.match(/^security definer$/gm) || []).length, 1);
});
