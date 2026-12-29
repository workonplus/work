// HWP-편집기 2단계: document-actions `hwp-open` and `hwp-overwrite` (../../supabase/functions/_shared/hwp-edit.ts).
// The real handler runs against mocked Auth/REST/Drive. Files and workspaces come from server rows only; overwrite
// needs the opened revision, a verified backup copy first, and is never retried or followed by a Drive delete.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { readBoundedJson } from '../../supabase/functions/_shared/bounded-json.mjs';
import { inspectBasketOriginal } from '../../supabase/functions/_shared/basket-file-origin.ts';
import { createHwpEdit, HwpEditError, backupName, stamp } from '../../supabase/functions/_shared/hwp-edit.ts';
import { fakeFolderStore } from '../helpers/fake-drive.mjs';
import { withEdgeShared } from './helpers/edge-shared.mjs';

const source = stripTypeScriptTypes(withEdgeShared(readFileSync(new URL('../../supabase/functions/document-actions/index.ts', import.meta.url), 'utf8')), { mode: 'strip' })
  .replace(/^import .*$/gm, '');
const DOC = '20000000-0000-4000-8000-000000000001', NOTE = '10000000-0000-4000-8000-000000000001', FILE = 'drive-hwp_1';
const HWP = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3, 4]), HWPX = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 9, 9]);
const MD5A = 'a'.repeat(32), MD5B = 'b'.repeat(32), MD5C = 'c'.repeat(32);

function harness(o = {}) {
  const state = {
    role: 'owner',
    document: { id: DOC, workspace_id: 'ws-1', file_id: FILE, file_name: '주간보고.hwp' },
    note: { id: NOTE, workspace_id: 'ws-1', attachments: [{ drive_file_id: FILE, file_name: '주간보고.hwp', mime_type: 'application/x-hwp', size_bytes: 8 }] },
    noteRefs: [], libraryRefs: [],
    content: HWP,
    drive: { id: FILE, name: '주간보고.hwp', mimeType: 'application/x-hwp', size: String(HWP.length), md5Checksum: MD5A, headRevisionId: 'rev-1', trashed: false, ownedByMe: true },
    folders: [{ id: 'backup-folder', ownedByMe: true, trashed: false }],
    ...o,
  };
  // S69-22: 폴더는 기본으로 표식(kptu_app_folder=edit_backup)이 붙은 것. 옛 폴더(표식 없음)는 unmarked:true.
  state.folders = state.folders.map(f => f.appProperties || f.unmarked ? f : { ...f, appProperties: { kptu_app_folder: 'edit_backup' } });
  const calls = [];
  let handler, metaReads = 0;
  const fetchMock = async (url, init = {}) => {
    // 이슈 #5071: 이 시험의 작업공간은 전체 기능(full_app)이다 — 줄인 작업공간의 거절은 slim-gate-actions.test.mjs·slim-edge-functions.test.mjs가 본다.
    if (String(url).includes('/rest/v1/rpc/app_workspace_is_full')) return Response.json(true);
    const u = new URL(String(url)), method = init.method || 'GET';
    calls.push({ path: u.pathname, search: u.searchParams, method, body: init.body });
    if (u.pathname === '/auth/v1/user') return Response.json({ id: 'owner-1' });
    if (u.pathname === '/token') return Response.json({ access_token: 'drive-token' });
    const table = u.pathname.startsWith('/rest/v1/') ? u.pathname.split('/').at(-1) : null;
    if (table === 'public_policy_drive_config') return Response.json([{ google_client_id: 'c', google_client_secret: 's' }]);
    if (table === 'app_drive_connections') return Response.json([{ google_refresh_token: 'r' }]);
    if (table === 'app_workspace_members') return Response.json(state.role ? [{ role: state.role, workspace_id: 'ws-1' }] : []);
    // S68-02: 서버 허용 표 nojo_words 작업공간(service role GET rpc). 기본은 이 작업공간(지금 이름), null = 아무도 없음(새 이름).
    if (table === 'app_operator_feature_workspace') {
      assert.equal(u.searchParams.get('p_feature'), 'nojo_words');
      if (state.featureStatus) return Response.json({}, { status: state.featureStatus });
      return Response.json(state.featureWs === undefined ? 'ws-1' : state.featureWs);
    }
    // S69-22: 맨 위 앱 폴더 id(service role). 기본은 없음.
    if (table === 'app_drive_settings') return Response.json(state.appRoot ? [{ root_folder_id: state.appRoot }] : []);
    if (table === 'app_documents') {
      if (u.searchParams.get('id')) return Response.json(state.document && u.searchParams.get('id') === 'eq.' + state.document.id ? [state.document] : []);
      return Response.json(state.libraryRefs);
    }
    if (table === 'app_notes') {
      // TRASH-다른삭제 5단계: noTrashColumn = DB 적용 전(42703 거절). deleted_at=is.null이 오면 휴지통 노트는 빠진다.
      if (u.searchParams.has('deleted_at') && state.noTrashColumn) return Response.json({ code: '42703', details: null, hint: null, message: 'column app_notes.deleted_at does not exist' }, { status: 400 });
      if (u.searchParams.has('deleted_at') && state.note?.deleted_at) return Response.json([]);
      if (u.searchParams.get('id')) return Response.json(state.note && u.searchParams.get('id') === 'eq.' + state.note.id ? [state.note] : []);
      assert.equal(u.searchParams.get('attachments'), `cs.${JSON.stringify([{ drive_file_id: FILE }])}`);
      return Response.json(state.noteRefs);
    }
    if (u.hostname === 'www.googleapis.com') {
      if (u.pathname === '/drive/v3/files' && method === 'GET') {
        if (state.folderSearchStatus) return Response.json({}, { status: state.folderSearchStatus });
        // S69-42: 이름 바꾸기 전 '같은 자리에 같은 이름 폴더가 있나'(app-folders.mjs sameNameQuery). 가짜 폴더는 모두 내 드라이브 맨 위.
        const same = /^name = '(.+)' and 'root' in parents and /.exec(u.searchParams.get('q') || '');
        if (same) return Response.json({ files: state.folders.filter(f => f.name === same[1]).map(f => ({ id: f.id })) });
        return Response.json({ files: state.folders.map(f => ({ parents: ['root'], ...f })) });
      }
      if (u.pathname === '/drive/v3/files' && method === 'POST') { state.folders.push({ id: 'new-folder', ownedByMe: true, trashed: false }); return Response.json({ id: 'new-folder' }); }
      // DRVFIX: 저장한 폴더 id로 바로 가져오기(없으면 404).
      const byId = /^\/drive\/v3\/files\/([^/]+)$/.exec(u.pathname);
      if (byId && method === 'GET' && byId[1] !== FILE) {
        const f = state.folders.find(x => x.id === decodeURIComponent(byId[1]));
        return f ? Response.json({ mimeType: 'application/vnd.google-apps.folder', parents: ['root'], ...f }) : Response.json({}, { status: 404 });
      }
      // BRAND-웹2흔적지우기: 옛 이름 백업 폴더의 이름만 바꾸기.
      const folderPatch = state.folders.find(f => method === 'PATCH' && u.pathname === `/drive/v3/files/${f.id}`);
      if (folderPatch) { const b = JSON.parse(init.body); if (b.name) folderPatch.name = b.name; if (b.appProperties) folderPatch.appProperties = { ...folderPatch.appProperties, ...b.appProperties }; return Response.json({ id: folderPatch.id, name: folderPatch.name }); }
      if (u.pathname === `/drive/v3/files/${FILE}/copy`) {
        if (state.copyStatus) return Response.json({}, { status: state.copyStatus });
        return Response.json({ id: 'backup-copy', name: JSON.parse(init.body).name, md5Checksum: state.copyMd5 ?? state.drive.md5Checksum });
      }
      if (u.pathname === `/upload/drive/v3/files/${FILE}`) {
        if (state.uploadThrows) throw new TypeError('network');
        if (state.uploadStatus) return Response.json({}, { status: state.uploadStatus });
        return Response.json(state.uploadBody ?? { id: FILE, headRevisionId: 'rev-2', md5Checksum: MD5B, size: String(init.body.length) });
      }
      if (u.pathname === `/drive/v3/files/${FILE}` && method === 'GET') {
        if (u.searchParams.get('alt') === 'media') return new Response(state.content);
        metaReads++;
        if (state.driveStatus) return Response.json({}, { status: state.driveStatus });
        return Response.json(typeof state.metaAt === 'function' ? state.metaAt(metaReads, state.drive) : state.drive);
      }
    }
    throw Error(`Unexpected ${method} ${u.href}`);
  };
  const Deno = { env: { get: k => ({ SUPABASE_URL: 'https://sb.example', SUPABASE_SERVICE_ROLE_KEY: 'service' })[k] }, serve: fn => { handler = fn; } };
  // DRVFIX: 편집 백업 폴더 id 저장·잠금은 가짜 store(state.saved: 저장한 id).
  state.store = fakeFolderStore(state.saved ? { 'ws-1:edit_backup_folder_id': state.saved } : {});
  new Function('Deno', 'fetch', 'console', 'inspectBasketOriginal', 'readBoundedJson', 'createHwpEdit', 'HwpEditError', 'createDocumentText', 'restFolderStore', source)(Deno, fetchMock, { error() {} }, inspectBasketOriginal, readBoundedJson, createHwpEdit, HwpEditError, () => { throw Error('document-text not used here'); }, () => state.store);
  const call = async init => {
    const r = await handler(new Request('https://sb.example/functions/v1/document-actions', { method: 'POST', ...init, headers: { Authorization: 'Bearer user-token', ...(init.headers || {}) } }));
    const info = r.headers.get('X-Web2-Hwp');
    if (info) return { status: r.status, info: JSON.parse(decodeURIComponent(info)), bytes: new Uint8Array(await r.arrayBuffer()), headers: r.headers };
    return { status: r.status, body: await r.json() };
  };
  return {
    state, calls,
    html: body => call({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'html-view', ...body }) }),
    open: body => call({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'hwp-open', ...body }) }),
    overwrite: (fields, bytes = Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 7, 7, 7])) => {
      const form = new FormData();
      form.set('action', 'hwp-overwrite');
      for (const [k, v] of Object.entries(fields)) form.set(k, v);
      if (bytes) form.set('file', new File([bytes], 'ignored-name.hwp', { type: 'application/x-hwp' }));
      return call({ body: form });
    },
  };
}
const drive = h => h.calls.filter(c => c.path.includes('/drive/v3/'));
const driveWrites = h => drive(h).filter(c => c.method !== 'GET');
// DRVFIX: 처음 채택한 폴더에 표식을 공개 속성(properties)으로 더하는 덤 쓰기(한 번). 다른 쓰기 순서를 볼 때는 빼고 본다.
const isMarkPatch = c => c.method === 'PATCH' && /^\/drive\/v3\/files\/[^/]+$/.test(c.path) && Object.keys(JSON.parse(c.body)).join() === 'properties';
const mainWrites = h => driveWrites(h).filter(c => !isMarkPatch(c));
const FOLDER_Q = /^'me' in owners and trashed = false and mimeType = 'application\/vnd\.google-apps\.folder' and \(\(\(\(appProperties has \{ key='kptu_app_folder' and value='edit_backup' \} or properties has \{ key='kptu_app_folder' and value='edit_backup' \}\)\) and \('root' in parents\)\) or \(\(name = '노조\+ 편집 백업' or name = 'WORK ON\+ 편집 백업' or name = 'Web2 편집 백업' or name = '복둥닷컴 편집 백업'\) and \('root' in parents\)\)\)$/;
const base = { base_revision: 'rev-1', base_md5: MD5A };

test('opens a library HWP from the server-read row with its Drive revision', async () => {
  const h = harness();
  const r = await h.open({ document_id: DOC, workspace_id: 'other-ws', file_id: 'client-file' });
  assert.equal(r.status, 200);
  assert.deepEqual([...r.bytes], [...HWP]);
  assert.deepEqual(r.info, { source: 'library', file_name: '주간보고.hwp', format: 'hwp', size: HWP.length, revision: 'rev-1', md5: MD5A, can_overwrite: true, shared: false });
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  assert.match(r.headers.get('Access-Control-Expose-Headers'), /X-Web2-Hwp/);
  assert.ok(drive(h).every(c => c.path.endsWith(FILE)), 'only the server-read Drive file');
  assert.deepEqual(driveWrites(h), []);
});

test('opens a basket HWPX attachment: overwrite is not offered and library sharing is reported', async () => {
  const h = harness({ note: { id: NOTE, workspace_id: 'ws-1', attachments: [{ drive_file_id: FILE, file_name: '안건.hwpx' }] }, content: HWPX, drive: { id: FILE, size: String(HWPX.length), md5Checksum: MD5A, headRevisionId: 'rev-1', trashed: false, ownedByMe: true }, libraryRefs: [{ id: DOC }] });
  const r = await h.open({ note_id: NOTE, drive_file_id: FILE });
  assert.equal(r.status, 200);
  assert.equal(r.info.format, 'hwpx');
  assert.equal(r.info.can_overwrite, false);
  assert.equal(r.info.shared, true);
  assert.deepEqual(driveWrites(h), []);
});

test('refusals happen before Drive: not owner, not HWP, unknown or mixed sources', async () => {
  for (const [o, body, code] of [
    [{ role: 'member' }, { document_id: DOC }, 'HWP_REFUSED'],
    [{ document: { id: DOC, workspace_id: 'ws-1', file_id: FILE, file_name: '사진.jpg' } }, { document_id: DOC }, 'NOT_HWP'],
    [{}, { document_id: '20000000-0000-4000-8000-000000000009' }, 'DOCUMENT_NOT_FOUND'],
    [{}, { note_id: NOTE, drive_file_id: 'someone-else' }, 'ATTACHMENT_NOT_FOUND'],
    [{}, { document_id: DOC, note_id: NOTE, drive_file_id: FILE }, 'INVALID_REQUEST'],
    [{}, { document_id: 'not-a-uuid' }, 'INVALID_REQUEST'],
  ]) {
    const h = harness(o);
    const r = await h.open(body);
    // 이슈 #5071: owner 작업공간이 없는 사람(role member)은 전체 기능 문에서 먼저 403 feature_off로 닫힌다(전에는 400 HWP_REFUSED) — 어느 쪽이든 Drive 전에 거절.
    const gated = o.role === 'member';
    assert.equal(r.status, gated ? 403 : 400, code);
    assert.equal(r.body.code, gated ? 'feature_off' : code);
    assert.deepEqual(drive(h), [], code);
  }
});

test('Drive problems on open are refusals that change nothing', async () => {
  for (const [o, status, code] of [
    [{ driveStatus: 404 }, 400, 'DRIVE_FILE_MISSING'],
    [{ drive: { id: FILE, size: '8', md5Checksum: MD5A, headRevisionId: 'rev-1', trashed: true, ownedByMe: true } }, 400, 'DRIVE_FILE_TRASHED'],
    [{ drive: { id: FILE, size: '8', md5Checksum: MD5A, headRevisionId: 'rev-1', trashed: false, ownedByMe: false } }, 400, 'DRIVE_FILE_INVALID'],
    [{ drive: { id: FILE, size: String(31 * 1024 * 1024), md5Checksum: MD5A, headRevisionId: 'rev-1', trashed: false, ownedByMe: true } }, 400, 'FILE_TOO_LARGE'],
    [{ metaAt: (n, d) => n === 1 ? d : { ...d, headRevisionId: 'rev-9' } }, 409, 'DRIVE_FILE_CHANGING'],
    [{ content: HWPX }, 409, 'DRIVE_FILE_CHANGING'],
    [{ content: Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]) }, 400, 'NOT_HWP'],
  ]) {
    const h = harness(o);
    const r = await h.open({ document_id: DOC });
    assert.equal(r.status, status, code);
    assert.equal(r.body.code, code);
    assert.deepEqual(driveWrites(h), [], code);
  }
});

test('overwrite keeps a dated backup copy of the opened revision first, then writes the HWP once', async () => {
  const h = harness({ now: true });
  const r = await h.overwrite({ document_id: DOC, ...base, workspace_id: 'other-ws', folder_id: 'client-folder' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.result, 'overwritten');
  assert.equal(r.body.revision, 'rev-2');
  assert.equal(r.body.backup.id, 'backup-copy');
  assert.match(r.body.backup.name, /^주간보고 편집 전 백업 \d{4}-\d{2}-\d{2} \d{4}\.hwp$/);
  const writes = mainWrites(h).map(c => `${c.method} ${c.path}`);
  assert.deepEqual(writes, [`POST /drive/v3/files/${FILE}/copy`, `PATCH /upload/drive/v3/files/${FILE}`]);
  const copy = mainWrites(h)[0];
  assert.deepEqual(JSON.parse(copy.body).parents, ['backup-folder']);
  const search = drive(h).find(c => c.path === '/drive/v3/files' && c.method === 'GET');
  assert.match(search.search.get('q'), FOLDER_Q);
  // DRVFIX: 찾은 폴더 id를 저장하고(다음부터는 그 id로만), 표식을 공개 속성에도 한 번 적는다.
  assert.equal(h.state.store.saved['ws-1:edit_backup_folder_id'], 'backup-folder');
  assert.deepEqual(driveWrites(h).filter(isMarkPatch).map(c => JSON.parse(c.body)), [{ properties: { kptu_app_folder: 'edit_backup' } }]);
  // Drive revision checked before the copy and again right before the write.
  const order = drive(h).filter(c => !isMarkPatch(c)).map(c => c.method + (c.path.endsWith('/copy') ? ' copy' : c.path.startsWith('/upload') ? ' upload' : c.path === '/drive/v3/files' ? ' folder' : ' meta'));
  assert.deepEqual(order, ['GET meta', 'GET folder', 'POST copy', 'GET meta', 'PATCH upload']);
  assert.equal(drive(h).some(c => c.method === 'DELETE'), false);
});

test('the backup folder is created once in My Drive root when missing', async () => {
  const h = harness({ folders: [] });
  const r = await h.overwrite({ note_id: NOTE, drive_file_id: FILE, ...base });
  assert.equal(r.status, 200);
  const created = driveWrites(h).find(c => c.path === '/drive/v3/files');
  assert.deepEqual(JSON.parse(created.body), { name: 'WORK ON+ 편집 백업', mimeType: 'application/vnd.google-apps.folder', parents: ['root'], appProperties: { kptu_app_folder: 'edit_backup' }, properties: { kptu_app_folder: 'edit_backup' } });
  assert.deepEqual(JSON.parse(driveWrites(h).find(c => c.path.endsWith('/copy')).body).parents, ['new-folder']);
  assert.equal(h.state.store.saved['ws-1:edit_backup_folder_id'], 'new-folder', 'DRVFIX: 만든 폴더 id를 저장');
});

test('BRAND-웹2흔적지우기: 옛 이름(Web2 편집 백업) 폴더는 새로 만들지 않고 이름만 바꿔 그대로 쓴다', async () => {
  const h = harness({ folders: [{ id: 'backup-folder', name: 'Web2 편집 백업', ownedByMe: true, trashed: false }] });
  const r = await h.overwrite({ document_id: DOC, ...base });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(driveWrites(h).filter(c => c.path === '/drive/v3/files' && c.method === 'POST').length, 0);
  const rename = mainWrites(h).find(c => c.method === 'PATCH' && c.path === '/drive/v3/files/backup-folder');
  assert.deepEqual(JSON.parse(rename.body), { name: 'WORK ON+ 편집 백업' }); // S69-41: 새로 쓰는 이름은 늘 새 이름
  assert.deepEqual(JSON.parse(driveWrites(h).find(c => c.path.endsWith('/copy')).body).parents, ['backup-folder']);
  // S69-42: 옛 '노조+ 편집 백업'도 쓸 때 새 이름으로. 새 이름 폴더는 이름을 다시 바꾸지 않는다.
  const nojo = harness({ folders: [{ id: 'backup-folder', name: '노조+ 편집 백업', ownedByMe: true, trashed: false }] });
  assert.equal((await nojo.overwrite({ document_id: DOC, ...base })).status, 200);
  assert.deepEqual(mainWrites(nojo).filter(c => c.path === '/drive/v3/files/backup-folder').map(c => JSON.parse(c.body)), [{ name: 'WORK ON+ 편집 백업' }]);
  const again = harness({ folders: [{ id: 'backup-folder', name: 'WORK ON+ 편집 백업', ownedByMe: true, trashed: false }] });
  assert.equal((await again.overwrite({ document_id: DOC, ...base })).status, 200);
  assert.equal(mainWrites(again).some(c => c.path === '/drive/v3/files/backup-folder'), false);
});

test('a changed Drive original is never overwritten', async () => {
  for (const o of [
    { drive: { id: FILE, size: '8', md5Checksum: MD5C, headRevisionId: 'rev-1', trashed: false, ownedByMe: true } },
    { drive: { id: FILE, size: '8', md5Checksum: MD5A, headRevisionId: 'rev-7', trashed: false, ownedByMe: true } },
    { metaAt: (n, d) => n === 1 ? d : { ...d, headRevisionId: 'rev-8' } },
    { copyMd5: MD5C },
  ]) {
    const h = harness(o);
    const r = await h.overwrite({ document_id: DOC, ...base });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'VERSION_CHANGED');
    assert.match(r.body.error, /새 파일로 저장/);
    assert.equal(driveWrites(h).some(c => c.path.startsWith('/upload')), false);
    assert.equal(drive(h).some(c => c.method === 'DELETE'), false, 'a backup copy is never removed');
  }
});

test('without a verified backup the original is not overwritten', async () => {
  for (const o of [{ folderSearchStatus: 500 }, { copyStatus: 403 }, { copyStatus: 500 }]) {
    const h = harness(o);
    const r = await h.overwrite({ document_id: DOC, ...base });
    assert.equal(r.status, 400);
    assert.equal(r.body.code, 'BACKUP_FAILED');
    assert.equal(driveWrites(h).some(c => c.path.startsWith('/upload')), false);
  }
});

test('HWPX originals, bad content and missing versions are refused before any Drive call', async () => {
  for (const [o, fields, bytes, code] of [
    [{ document: { id: DOC, workspace_id: 'ws-1', file_id: FILE, file_name: '안건.hwpx' } }, { document_id: DOC, ...base }, undefined, 'OVERWRITE_HWP_ONLY'],
    [{}, { document_id: DOC, ...base }, Uint8Array.from([0x50, 0x4b, 0x03, 0x04]), 'NOT_HWP'],
    [{}, { document_id: DOC, ...base }, null, 'FILE_MISSING'],
    [{}, { document_id: DOC, base_revision: 'rev-1' }, undefined, 'INVALID_REQUEST'],
    [{ role: 'member' }, { document_id: DOC, ...base }, undefined, 'HWP_REFUSED'],
  ]) {
    const h = harness(o);
    const r = await h.overwrite(fields, bytes);
    const gated = o.role === 'member'; // 이슈 #5071: 위와 같음
    assert.equal(r.status, gated ? 403 : 400, code);
    assert.equal(r.body.code, gated ? 'feature_off' : code);
    assert.deepEqual(drive(h), [], code);
  }
});

test('a file both the library and the basket use needs the shared confirmation', async () => {
  for (const [o, fields] of [[{ noteRefs: [{ id: NOTE }] }, { document_id: DOC }], [{ libraryRefs: [{ id: DOC }] }, { note_id: NOTE, drive_file_id: FILE }]]) {
    const refused = harness(o);
    const r = await refused.overwrite({ ...fields, ...base });
    assert.equal(r.status, 409);
    assert.equal(r.body.code, 'SHARED_CONFIRM_REQUIRED');
    assert.deepEqual(drive(refused), []);
    const confirmed = harness(o);
    assert.equal((await confirmed.overwrite({ ...fields, ...base, confirm_shared: '1' })).status, 200);
  }
});

test('an unknown write result is reported once with the backup and never sent again', async () => {
  for (const o of [{ uploadThrows: true }, { uploadStatus: 500 }, { uploadStatus: 502 }, { uploadBody: { id: FILE } }, { uploadBody: { id: FILE, headRevisionId: 'rev-2', md5Checksum: MD5B, size: '1' } }]) {
    const h = harness(o);
    const r = await h.overwrite({ document_id: DOC, ...base });
    assert.equal(r.status, 503, JSON.stringify(o));
    assert.equal(r.body.code, 'RESULT_UNKNOWN');
    assert.deepEqual(r.body.backup.id, 'backup-copy');
    assert.equal(driveWrites(h).filter(c => c.path.startsWith('/upload')).length, 1);
    assert.equal(drive(h).some(c => c.method === 'DELETE'), false);
  }
  const rejected = harness({ uploadStatus: 403 });
  const r = await rejected.overwrite({ document_id: DOC, ...base });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'OVERWRITE_REJECTED');
});

test('backup names carry the Korean date and time', () => {
  const at = new Date('2026-10-15T05:30:00Z');
  assert.equal(stamp(at), '2026-10-15 1430');
  assert.equal(backupName('주간보고.HWP', at), '주간보고 편집 전 백업 2026-10-15 1430.hwp');
});

test('the existing JSON actions are unchanged by the HWP routes', async () => {
  const h = harness();
  const r = await h.open({ action: 'something-else', document_id: DOC });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, 'Unknown action');
  const form = harness();
  const f = new FormData(); f.set('action', 'delete'); f.set('document_id', DOC);
  const other = await form.overwrite({ action: 'delete', document_id: DOC });
  assert.equal(other.status, 400);
  assert.equal(other.body.error, 'Unknown action');
  assert.deepEqual(drive(form), []);
});

// MD-표시보완: `html-view` reads a basket .html attachment as text for the sandboxed frame. Read only.
const HTML_NOTE = { id: NOTE, workspace_id: 'ws-1', attachments: [{ drive_file_id: FILE, file_name: 'chatgpt-20261015-1430.html', mime_type: 'text/html', size_bytes: 20 }] };
const PAGE = new TextEncoder().encode('<!doctype html><p>카드</p>');
const htmlDrive = (o = {}) => ({ id: FILE, name: 'chatgpt.html', mimeType: 'text/html', size: String(PAGE.length), md5Checksum: MD5A, headRevisionId: 'rev-1', trashed: false, ownedByMe: true, ...o });

test('html-view returns a basket HTML attachment as text and writes nothing', async () => {
  const h = harness({ note: HTML_NOTE, content: PAGE, drive: htmlDrive() });
  const r = await h.html({ note_id: NOTE, drive_file_id: FILE, workspace_id: 'other-ws' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, file_name: 'chatgpt-20261015-1430.html', size: PAGE.length, html: '<!doctype html><p>카드</p>' });
  assert.ok(drive(h).every(c => c.path.endsWith(FILE)), 'only the server-read Drive file');
  assert.deepEqual(driveWrites(h), []);
  assert.deepEqual(h.calls.filter(c => c.path.startsWith('/rest/v1/') && c.method !== 'GET'), []);
});

// PRESS-자료실편입: 자료실 자료(`kind:"library"`)의 .html도 같은 검사(서버가 읽은 행·owner·2MB·읽기 전용)로 연다.
const HTML_DOC = { id: DOC, workspace_id: 'ws-1', file_id: FILE, file_name: '2025-03-04-statement.html' };

test('html-view returns a library HTML document as text from the server-read row and writes nothing', async () => {
  const h = harness({ document: HTML_DOC, content: PAGE, drive: htmlDrive() });
  const r = await h.html({ document_id: DOC, workspace_id: 'other-ws', file_id: 'client-file' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, file_name: '2025-03-04-statement.html', size: PAGE.length, html: '<!doctype html><p>카드</p>' });
  assert.ok(drive(h).length > 0 && drive(h).every(c => c.path.endsWith(FILE)), 'only the server-read Drive file');
  assert.deepEqual(driveWrites(h), []);
  assert.deepEqual(h.calls.filter(c => c.path.startsWith('/rest/v1/') && c.method !== 'GET'), []);
});

test('html-view refuses library documents before Drive: non-HTML (hwp), missing, no Drive file and non-owners', async () => {
  for (const [o, body, code] of [
    [{}, { document_id: DOC }, 'NOT_HTML'],
    [{ document: { ...HTML_DOC, file_name: '주간보고.hwpx' } }, { document_id: DOC }, 'NOT_HTML'],
    [{ document: { ...HTML_DOC, file_name: '자료.pdf' } }, { document_id: DOC }, 'NOT_HTML'],
    [{ document: HTML_DOC }, { document_id: '20000000-0000-4000-8000-000000000009' }, 'DOCUMENT_NOT_FOUND'],
    [{ document: { ...HTML_DOC, file_id: null } }, { document_id: DOC }, 'DRIVE_FILE_MISSING'],
    [{ document: HTML_DOC, role: 'member' }, { document_id: DOC }, 'HWP_REFUSED'],
    [{ document: HTML_DOC }, { document_id: DOC, note_id: NOTE, drive_file_id: FILE }, 'INVALID_REQUEST'],
  ]) {
    const h = harness(o);
    const r = await h.html(body);
    assert.equal(r.status, 400, code);
    assert.equal(r.body.code, code);
    assert.deepEqual(drive(h), [], code);
  }
});

test('html-view refuses library HTML over 2MB without downloading', async () => {
  const h = harness({ document: HTML_DOC, content: PAGE, drive: htmlDrive({ size: String(2 * 1024 * 1024 + 1) }) });
  const r = await h.html({ document_id: DOC });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'FILE_TOO_LARGE');
  assert.ok(!h.calls.some(c => c.search?.get('alt') === 'media'), 'not downloaded');
});

test('hwp-open still refuses library HTML documents (editor is HWP/HWPX only)', async () => {
  const h = harness({ document: HTML_DOC, content: PAGE, drive: htmlDrive() });
  const r = await h.open({ document_id: DOC });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'NOT_HWP');
  assert.deepEqual(drive(h), []);
});

test('html-view refuses before Drive: non-HTML, other notes and non-owners', async () => {
  for (const [o, body, code] of [
    [{}, { note_id: NOTE, drive_file_id: FILE }, 'NOT_HTML'],
    [{ note: HTML_NOTE }, { note_id: NOTE, drive_file_id: 'someone-else' }, 'ATTACHMENT_NOT_FOUND'],
    [{ note: HTML_NOTE, role: 'member' }, { note_id: NOTE, drive_file_id: FILE }, 'HWP_REFUSED'],
  ]) {
    const h = harness(o);
    const r = await h.html(body);
    assert.equal(r.status, 400, code);
    assert.equal(r.body.code, code);
    assert.deepEqual(drive(h), [], code);
  }
});

test('html-view refuses pages over 2MB and files that change while read', async () => {
  let h = harness({ note: HTML_NOTE, content: PAGE, drive: htmlDrive({ size: String(2 * 1024 * 1024 + 1) }) });
  let r = await h.html({ note_id: NOTE, drive_file_id: FILE });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'FILE_TOO_LARGE');
  assert.ok(!h.calls.some(c => c.search?.get('alt') === 'media'), 'not downloaded');
  h = harness({ note: HTML_NOTE, content: PAGE, drive: htmlDrive({ size: String(PAGE.length + 3) }) });
  r = await h.html({ note_id: NOTE, drive_file_id: FILE });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'DRIVE_FILE_CHANGING');
});

// ---- TRASH-다른삭제 5단계: 서버 키로 읽는 노트에서 휴지통 노트를 뺀다(공유 검사는 일부러 거르지 않는다) ----
const noteReads = h => h.calls.filter(c => c.path === '/rest/v1/app_notes');

test('a trashed note attachment cannot be opened: refused before Drive', async () => {
  const h = harness({ note: { id: NOTE, workspace_id: 'ws-1', attachments: [{ drive_file_id: FILE, file_name: '안건.hwp' }], deleted_at: '2026-10-26T00:00:00Z' } });
  const r = await h.open({ note_id: NOTE, drive_file_id: FILE });
  assert.equal(r.body.code, 'NOTE_NOT_FOUND');
  assert.deepEqual(drive(h), []);
  assert.equal(noteReads(h)[0].search.get('deleted_at'), 'is.null');
});

test('before the database has deleted_at the basket attachment opens after one unfiltered re-read', async () => {
  const h = harness({ noTrashColumn: true, note: { id: NOTE, workspace_id: 'ws-1', attachments: [{ drive_file_id: FILE, file_name: '안건.hwp' }] } });
  const r = await h.open({ note_id: NOTE, drive_file_id: FILE });
  assert.equal(r.status, 200);
  const reads = noteReads(h).filter(c => c.search.get('id'));
  assert.equal(reads.length, 2);
  assert.equal(reads[0].search.get('deleted_at'), 'is.null');
  assert.equal(reads[1].search.has('deleted_at'), false);
});

test('library HWP sharing check still counts every note that uses the Drive file, trashed ones included', async () => {
  const h = harness({ noteRefs: [{ id: 'other-note' }] });
  const r = await h.open({ document_id: DOC });
  assert.equal(r.info.shared, true);
  const refs = noteReads(h).filter(c => c.search.has('attachments'));
  assert.equal(refs.length, 1);
  assert.equal(refs[0].search.has('deleted_at'), false);
});

// S68-02: 편집 백업 폴더 — 이미 있는 폴더는 이름 그대로(노조+ 먼저), 없을 때만 만든다. 새 사용자는 'WORK ON+ 편집 백업', nojo_words·확인 실패는 '노조+ 편집 백업'.
test('S68-02: 새 사용자 편집 백업 폴더는 WORK ON+, 이미 있는 노조+ 폴더는 그대로 계속 쓴다', async () => {
  const fresh = harness({ folders: [], featureWs: null });
  const r = await fresh.overwrite({ document_id: DOC, ...base });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(JSON.parse(driveWrites(fresh).find(c => c.path === '/drive/v3/files').body).name, 'WORK ON+ 편집 백업');
  assert.equal(r.body.backup.folder, 'WORK ON+ 편집 백업');
  const otherOwner = harness({ folders: [], featureWs: '10000000-0000-4000-8000-0000000000ff' });
  await otherOwner.overwrite({ document_id: DOC, ...base });
  assert.equal(JSON.parse(driveWrites(otherOwner).find(c => c.path === '/drive/v3/files').body).name, 'WORK ON+ 편집 백업');
  for (const o of [{ featureWs: 'ws-1' }, { featureStatus: 500 }]) {
    const h = harness({ folders: [], ...o });
    assert.equal((await h.overwrite({ document_id: DOC, ...base })).status, 200);
    // S69-41: 구글 드라이브 폴더는 nojo_words·확인 실패여도 새로 만들 때 새 이름.
    assert.equal(JSON.parse(driveWrites(h).find(c => c.path === '/drive/v3/files').body).name, 'WORK ON+ 편집 백업', JSON.stringify(o));
  }
  // DRVFIX(12/15): 저장한 id가 없는데 백업 폴더가 둘이면 고르지 않고 덮어쓰기를 멈춘다(원본 그대로, 새 폴더도 만들지 않음).
  const both = harness({ featureWs: null, folders: [
    { id: 'new-one', name: 'WORK ON+ 편집 백업', ownedByMe: true, trashed: false },
    { id: 'kept-one', name: '노조+ 편집 백업', ownedByMe: true, trashed: false },
  ] });
  const b = await both.overwrite({ document_id: DOC, ...base });
  assert.equal(b.status, 400, JSON.stringify(b.body)); assert.equal(b.body.code, 'BACKUP_FOLDER_PROBLEM'); // 쓰기 전 거절
  assert.match(b.body.error, /편집 백업 폴더가 둘이라 덮어쓰지 않았습니다/);
  assert.equal(driveWrites(both).length, 0, '드라이브에 아무것도 쓰지 않는다');
  // 저장한 id가 있으면 그 폴더만(같은 이름이 여럿이어도).
  const pinned = harness({ featureWs: null, saved: 'kept-one', folders: [
    { id: 'new-one', name: 'WORK ON+ 편집 백업', ownedByMe: true, trashed: false },
    { id: 'kept-one', name: '노조+ 편집 백업', ownedByMe: true, trashed: false },
  ] });
  const pr = await pinned.overwrite({ document_id: DOC, ...base });
  assert.equal(pr.status, 200, JSON.stringify(pr.body));
  assert.deepEqual(JSON.parse(driveWrites(pinned).find(c => c.path.endsWith('/copy')).body).parents, ['kept-one']);
  assert.ok(!drive(pinned).some(c => c.path === '/drive/v3/files' && c.method === 'GET' && /appProperties has/.test(c.search.get('q') || '')), '저장한 id가 있으면 표식·이름으로 찾지 않는다(이름 맞추기 확인만)');
  // 저장한 폴더가 없어졌으면 새로 만들지 않고 멈춘다.
  const gone = harness({ saved: 'gone-folder1', folders: [{ id: 'backup-folder', name: 'WORK ON+ 편집 백업', ownedByMe: true, trashed: false }] });
  const g = await gone.overwrite({ document_id: DOC, ...base });
  assert.equal(g.status, 400); assert.match(g.body.error, /편집 백업 폴더를 찾지 못해 덮어쓰지 않았습니다/);
  assert.equal(driveWrites(gone).length, 0);
  // 옛 Web2 폴더는 WORK ON+ 이름으로만 바꾼다.
  const web2 = harness({ featureWs: null, folders: [{ id: 'backup-folder', name: 'Web2 편집 백업', ownedByMe: true, trashed: false }] });
  const w = await web2.overwrite({ document_id: DOC, ...base });
  assert.deepEqual(JSON.parse(mainWrites(web2).find(c => c.method === 'PATCH' && c.path === '/drive/v3/files/backup-folder').body), { name: 'WORK ON+ 편집 백업' });
  assert.equal(w.body.backup.folder, 'WORK ON+ 편집 백업');
});

// S69-22: 편집 백업 폴더는 표식으로 찾고, 맨 위 또는 맨 위 앱 폴더 바로 아래 어디에 있어도 같은 폴더. 새로 만들 때는 맨 위 앱 폴더 아래.
test('S69-22: 맨 위 앱 폴더를 알면 그 아래도 찾고 새 폴더는 그 아래에 만든다 — 옮긴 뒤 새 폴더를 또 만들지 않는다', async () => {
  const ROOT = 'app-root-folder-1';
  const moved = harness({ appRoot: ROOT });
  assert.equal((await moved.overwrite({ document_id: DOC, ...base })).status, 200);
  const q = drive(moved).find(c => c.path === '/drive/v3/files' && c.method === 'GET').search.get('q');
  assert.match(q, /\('root' in parents or 'app-root-folder-1' in parents\)/);
  assert.equal(driveWrites(moved).some(c => c.path === '/drive/v3/files' && c.method === 'POST'), false, '옮겨진 폴더를 그대로 쓴다');
  assert.equal(mainWrites(moved).some(c => c.method === 'PATCH' && c.path === '/drive/v3/files/backup-folder'), false, '표식 있는 폴더는 고치지 않는다(공개 속성 표식 덤만)');
  const fresh = harness({ appRoot: ROOT, folders: [] });
  assert.equal((await fresh.overwrite({ document_id: DOC, ...base })).status, 200);
  assert.deepEqual(JSON.parse(driveWrites(fresh).find(c => c.path === '/drive/v3/files').body).parents, [ROOT]);
});

test('S69-22·S69-42: 표식이 없는 옛 편집 백업 폴더는 이름으로 한 번 찾아 표식을 적고 옛 이름은 새 이름으로(같은 PATCH 한 번)', async () => {
  const h = harness({ folders: [{ id: 'backup-folder', name: '노조+ 편집 백업', ownedByMe: true, trashed: false, unmarked: true }] });
  const r = await h.overwrite({ document_id: DOC, ...base });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const patches = mainWrites(h).filter(c => c.method === 'PATCH' && c.path === '/drive/v3/files/backup-folder');
  assert.deepEqual(patches.map(c => JSON.parse(c.body)), [{ name: 'WORK ON+ 편집 백업', appProperties: { kptu_app_folder: 'edit_backup' } }]);
  assert.equal(r.body.backup.folder, 'WORK ON+ 편집 백업');
  assert.deepEqual(JSON.parse(driveWrites(h).find(c => c.path.endsWith('/copy')).body).parents, ['backup-folder'], '같은 폴더(id)에 백업');
  // DRVFIX: 표식 없는 같은 이름 폴더가 둘이면(옛 이름·새 이름) 고르지 않고 멈춘다.
  const dup = harness({ folders: [
    { id: 'backup-folder', name: '노조+ 편집 백업', ownedByMe: true, trashed: false, unmarked: true },
    { id: 'person-made1', name: 'WORK ON+ 편집 백업', ownedByMe: true, trashed: false, unmarked: true },
  ] });
  const d = await dup.overwrite({ document_id: DOC, ...base });
  assert.equal(d.status, 400); assert.equal(d.body.code, 'BACKUP_FOLDER_PROBLEM');
  assert.equal(driveWrites(dup).length, 0);
  // 표식이 붙은 폴더가 있으면 이름이 같은 다른 폴더보다 먼저 쓴다(옮기거나 이름을 바꿔도 같은 폴더).
  const both = harness({ folders: [
    { id: 'old-name-only', name: '노조+ 편집 백업', ownedByMe: true, trashed: false, unmarked: true },
    { id: 'marked-one', name: '내 백업', ownedByMe: true, trashed: false },
  ] });
  assert.equal((await both.overwrite({ document_id: DOC, ...base })).status, 200);
  assert.deepEqual(JSON.parse(driveWrites(both).find(c => c.path.endsWith('/copy')).body).parents, ['marked-one']);
});
