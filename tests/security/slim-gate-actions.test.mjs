// 이용자 기능 줄이기(이슈 #5071, docs/design/slim-users.md 3-2): 서버 함수의 '전체 기능만' 문. 네트워크 없음, 자료는 모두 가짜.
// ① 함수 원문에서 동작 이름을 빠짐없이 뽑아 동작 표(_shared/slim-gate.mjs)와 맞춰 본다 — 분류 없는 동작·사라진 동작이 있으면 실패.
// ② 문 자체: keep은 판정을 읽지 않고 지나감, full·표에 없음은 전체 기능만, 판정을 못 읽으면 닫힘.
// ③ 함수마다: 줄인 작업공간은 full 동작이 클라우드·색인에 닿기 전에 403 feature_off, keep 동작은 문을 지나감, 운영자(full_app)는 전과 같음.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const G = await import('../../supabase/functions/_shared/slim-gate.mjs');
const src = p => readFileSync(new URL('../../supabase/functions/' + p, import.meta.url), 'utf8');
const sorted = a => [...new Set(a)].sort();
const all = (text, re) => [...text.matchAll(re)].map(m => m[1]);
// 처리기의 `const actions = { async name({…}) {…}, … }` 표에서 동작 이름(4칸 들여쓰기 줄)을 뽑는다.
const tableKeys = text => all(text.slice(text.indexOf('const actions: Record<string,')), /^ {4}async "?([a-z_-]+)"?\(\{/gm);

const SOURCES = {
  'cloud-files': () => tableKeys(src('cloud-files/handler.ts')),
  'gdrive-photos': () => tableKeys(src('gdrive-photos/handler.ts')),
  'onedrive-photos': () => { const t = src('onedrive-photos/handler.ts'); return [...tableKeys(t), ...all(t, /if \(action === "([a-z-]+)"\) return await/g)]; },
  'photo-looks-drive': () => all(src('photo-looks-drive/handler.ts'), /action === "([a-z]+)"/g),
  'store-copy': () => all(src('store-copy/handler.ts').match(/\[("sync", [^\]]+)\]\.includes\(action\)/)[1], /"([a-z]+)"/g),
  'library-files': () => {
    const t = src('library-files/index.ts');
    return [...all(t, /searchParams\.get\('action'\)==='([a-z-]+)'/g), ...all(t, /input\?\.action[!=]==\s*'([a-z-]+)'/g),
      ...all(String(G.slimLibraryUploadAction), /return '(upload:[a-z_]+)'/g)];
  },
  'document-actions': () => { const t = src('document-actions/index.ts'); return [...all(t, /\baction === '([a-z-]+)'/g), ...all(t, /form\.get\('action'\) !== '([a-z-]+)'/g)]; },
  'workspace-drive': () => all(src('workspace-drive/index.ts'), /action==='([a-z-]+)'/g),
};

test('동작 표: 함수 원문의 동작 이름과 표가 정확히 같다(분류 없는 동작 0개, 없는 동작 0개), 값은 keep·full·split뿐', () => {
  assert.deepEqual(Object.keys(G.SLIM_ACTIONS).sort(), Object.keys(SOURCES).sort());
  for (const [fn, read] of Object.entries(SOURCES)) {
    const found = sorted(read()), listed = Object.keys(G.SLIM_ACTIONS[fn]).sort();
    assert.ok(found.length >= 3, fn + ' 동작을 뽑지 못함');
    assert.deepEqual(found.filter(a => !listed.includes(a)), [], fn + ': 분류 없는 동작');
    assert.deepEqual(listed.filter(a => !found.includes(a)), [], fn + ': 원문에 없는 동작');
    for (const a of listed) assert.ok(G.SLIM_VERDICTS.includes(G.SLIM_ACTIONS[fn][a]), `${fn}.${a}`);
  }
  // 올리기 동작 이름은 요청 모양 하나에 하나.
  const up = G.slimLibraryUploadAction;
  assert.equal(up({mode: 'record_line', meetingId: 'm'}), 'upload:record_line');
  assert.equal(up({replaceId: 'd', meetingId: 'm'}), 'upload:replace');
  assert.equal(up({receive: 'required'}), 'upload:receive');
  assert.equal(up({folderId: 'set'}), 'upload:folder');
  assert.equal(up({meetingId: 'm'}), 'upload:meeting');
  assert.equal(up({}), 'upload:new'); assert.equal(up(), 'upload:new');
  // onedrive-photos: 표 밖에서 바로 가르는 동작 묶음(DIRECT_ACTIONS)이 if 줄과 같다.
  const od = src('onedrive-photos/handler.ts');
  assert.deepEqual(sorted(all(od.match(/const DIRECT_ACTIONS = new Set\(\[([^\]]+)\]\)/)[1], /"([a-z-]+)"/g)), sorted(all(od, /if \(action === "([a-z-]+)"\) return await/g)));
});

test('남기는 기능이 쓰는 동작은 keep, 끄는 기능의 쓰기는 full(설계 3-2 표)', () => {
  const v = G.slimVerdict;
  const keep = {
    'gdrive-photos': ['status', 'list', 'thumb', 'media', 'folders', 'sync'],                                   // 보드에 사진 넣기
    'onedrive-photos': ['status', 'auth-start', 'auth-finish', 'photo', 'photo-urls', 'media-url', 'photos-meta-read', 'photos', 'library', 'sync'], // 일기의 그날 사진
    'library-files': ['upload:meeting', 'upload:record_line', 'upload:new', 'photo', 'photo-brief'],              // 사업 보고·조직 첨부
    'document-actions': ['document-text', 'html-view', 'register-basket-attachment', 'link-event-photo', 'trash-file', 'restore-file'], // 보기·노트/일정 첨부
    'workspace-drive': ['download', 'download-token'],                                                           // 내려받기
  };
  const full = {
    'gdrive-photos': ['rename', 'move', 'trash', 'folder-create', 'folder-rename', 'folder-trash', 'desc-set', 'photos-meta-write'],
    'onedrive-photos': ['photo-delete', 'photos-meta-write', 'photos-move', 'folder-create', 'folder-rename', 'folder-move', 'folder-delete', 'trash-purge', 'trash-restore'],
    'photo-looks-drive': ['list', 'get', 'put'],
    'store-copy': ['sync', 'check', 'fill'],
    'library-files': ['upload:replace', 'upload:receive', 'upload:folder', 'drive-auto', 'previous-keep'],
    'document-actions': ['hwp-open', 'hwp-overwrite', 'register-drive-file'],
    'workspace-drive': ['upload', 'drive-mirror', 'drive-place', 'gather-folders'],
  };
  for (const [fn, list] of Object.entries(keep)) for (const a of list) assert.equal(v(fn, a), 'keep', `${fn}.${a}`);
  for (const [fn, list] of Object.entries(full)) for (const a of list) assert.equal(v(fn, a), 'full', `${fn}.${a}`);
  for (const a of Object.keys(G.SLIM_ACTIONS['cloud-files'])) assert.equal(v('cloud-files', a), 'full', a);
  for (const a of ['rename-file', 'delete', 'delete-many', 'purge']) assert.equal(v('document-actions', a), 'split', a);
  // 표에 없는 것·이상한 값은 null(부르는 쪽이 full로 다룬다). 물려받은 이름(toString 등)에 속지 않는다.
  for (const a of ['nope', '', 'toString', '__proto__', 'constructor', null, 3]) assert.equal(v('cloud-files', a), null, String(a));
  assert.equal(v('no-such-function', 'status'), null);
});

test('문: keep은 판정을 읽지 않는다 · full/표에 없음은 전체 기능만 · 못 읽으면 닫힘 · 요청당 한 번만 읽는다', async () => {
  const gate = (answer) => { let reads = 0; const g = G.createSlimGate('gdrive-photos', async () => { reads++; if (answer instanceof Error) throw answer; return answer; }); return {g, reads: () => reads}; };
  { const {g, reads} = gate(false); assert.equal(await g.ok('list'), true); await g.check('thumb'); assert.equal(reads(), 0, 'keep은 허용 표를 읽지 않는다'); }
  for (const bad of [false, null, undefined, 'true', 1, {}, [], new Error('down')]) {
    const {g, reads} = gate(bad);
    assert.equal(await g.ok('rename'), false, String(bad));
    assert.equal(await g.ok('some-new-action'), false, '표에 없는 동작은 닫힌 쪽');
    await assert.rejects(g.check('trash'), e => e instanceof G.SlimGateError && e.status === 403 && e.code === 'feature_off' && e.message === '이 계정에서는 쓰지 않는 기능이에요.');
    assert.equal(reads(), 1, '요청당 한 번');
  }
  { const {g, reads} = gate(true); assert.equal(await g.ok('rename'), true); assert.equal(await g.ok('some-new-action'), true); await g.check('trash'); assert.equal(reads(), 1); }
  assert.throws(() => G.createSlimGate('no-such-function', async () => true));
  assert.equal(G.SLIM_FEATURE, 'full_app');
});

test('split: 전체 기능이면 대상 줄을 읽지 않고 지나감 · 줄인 작업공간은 남기는 줄만 · 판정 오류는 닫힘', async () => {
  const make = (full) => G.createSlimGate('document-actions', async () => full);
  let asked = 0;
  assert.equal(await make(true).okSplit('delete', async () => { asked++; return false; }), true); assert.equal(asked, 0);
  assert.equal(await make(false).okSplit('delete', async () => true), true);
  for (const kept of [async () => false, async () => 'yes', async () => { throw new Error('x'); }]) {
    assert.equal(await make(false).okSplit('purge', kept), false);
    await assert.rejects(make(false).split('purge', kept), e => e.code === 'feature_off');
  }
  await make(false).split('rename-file', async () => true);
  // split이 아닌 동작을 split으로 부르면 kept()가 참이어도 전체 기능만.
  assert.equal(await make(false).okSplit('hwp-open', async () => true), false);
  await assert.rejects(make(false).split('hwp-open', async () => true), e => e.code === 'feature_off');
  // split 동작을 check()로 부르면 닫힌 쪽(전체 기능만).
  assert.equal(await make(false).ok('delete'), false);
  // 남기는 기록에 붙은 줄: 사업 보고·사업·조직에 이어졌거나 노트가 가리킴.
  const A = G.slimAttachedDocument;
  assert.equal(A({meeting_id: 'm'}), true); assert.equal(A({project_id: 'p'}), true); assert.equal(A({organization_id: 'o'}), true);
  assert.equal(A({meeting_id: null, project_id: null, organization_id: null}), false);
  assert.equal(A({}, true), true); assert.equal(A({meeting_id: ''}), false); assert.equal(A(null, true), false); assert.equal(A({}, 'yes'), false);
});

// ---- 함수마다: 실제 처리기 + 지어낸 Auth·DB ----
const SB = 'https://synthetic.supabase.test', WS = 'a0000000-0000-4000-8000-000000000001', OWNER = 'b0000000-0000-4000-8000-000000000001';
const send = (body, status = 200) => new Response(JSON.stringify(body), {status, headers: {'Content-Type': 'application/json'}});
const jwt = ['e30', Buffer.from(JSON.stringify({sub: OWNER, role: 'authenticated'})).toString('base64url'), 'sig'].join('.');
const env = n => ({SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'anon-synthetic', SUPABASE_SERVICE_ROLE_KEY: 'service-synthetic'})[n];
const FULL_CASES = [['줄인 작업공간', false], ['판정 함수 없음(404)', 404], ['판정 읽기 실패(500)', 500], ['모양 틀린 답', 'true']];

// 서버 키 PostgREST로 도는 처리기(cloud-files·gdrive-photos)용 가짜: Auth·owner 줄·전체 기능 판정만 답하고, 그 밖의 요청은 적어 두고 500.
function restWorld(full) {
  const calls = {full: 0, other: []};
  const fetch = async (url, init = {}) => {
    const u = new URL(String(url));
    if (u.origin === SB && u.pathname === '/auth/v1/user') return send({id: OWNER});
    if (u.origin === SB && u.pathname === '/rest/v1/app_workspace_members') return send([{workspace_id: WS, role: 'owner'}]);
    if (u.origin === SB && u.pathname === '/rest/v1/rpc/app_workspace_is_full') {
      calls.full++;
      assert.equal(init.headers.Authorization, 'Bearer service-synthetic'); assert.deepEqual(JSON.parse(init.body), {p_workspace: WS}, '작업공간은 서버가 정한 값');
      return typeof full === 'number' ? send({}, full) : send(full);
    }
    calls.other.push(`${init.method || 'GET'} ${u.origin === SB ? u.pathname : u.origin}`);
    return send({}, 500);
  };
  return {fetch, calls};
}
const post = (handler, fn, body) => handler(new Request(`${SB}/functions/v1/${fn}`, {method: 'POST', headers: {Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}));
const errOf = async r => { try { return (await r.json()).error; } catch { return null; } };

for (const [fn, file, factory] of [['cloud-files', 'cloud-files/handler.ts', 'createCloudFilesHandler'], ['gdrive-photos', 'gdrive-photos/handler.ts', 'createGdriveHandler']]) {
  test(`${fn}: 줄인 작업공간의 full 동작은 클라우드·색인에 닿기 전에 403 feature_off, keep 동작은 문을 지남, 운영자는 그대로`, async () => {
    const H = await import('../../supabase/functions/' + file);
    for (const [action, verdict] of Object.entries(G.SLIM_ACTIONS[fn])) {
      for (const [label, full] of FULL_CASES) {
        const w = restWorld(full), handler = H[factory]({env, fetch: w.fetch, now: () => Date.parse('2026-12-24T03:00:00Z')});
        const r = await post(handler, fn, {action, confirm: true});
        if (verdict === 'full') {
          assert.equal(r.status, 403, `${action} ${label}`); assert.equal(await errOf(r), 'feature_off', `${action} ${label}`);
          assert.deepEqual(w.calls.other, [], `${action} ${label}: 거절 전에 아무 데도 닿지 않는다`); assert.equal(w.calls.full, 1);
        } else {
          assert.notEqual(await errOf(r), 'feature_off', `${action} ${label}`); assert.equal(w.calls.full, 0, `${action}: keep은 판정을 읽지 않는다`);
        }
      }
      const w = restWorld(true), handler = H[factory]({env, fetch: w.fetch, now: () => Date.parse('2026-12-24T03:00:00Z')});
      const r = await post(handler, fn, {action, confirm: true});
      assert.notEqual(await errOf(r), 'feature_off', `${action}: 전체 기능 작업공간은 문을 지난다`);
      assert.equal(w.calls.full, verdict === 'full' ? 1 : 0);
    }
    // 모르는 동작은 전처럼 400(판정을 읽지 않는다).
    const w = restWorld(false), handler = H[factory]({env, fetch: w.fetch});
    const r = await post(handler, fn, {action: 'no-such-action'});
    assert.equal(r.status, 400); assert.equal(await errOf(r), 'action_invalid'); assert.equal(w.calls.full, 0);
  });
}

test('cloud-files 뒤에서 도는 일: 줄인 작업공간의 기다리는 줄은 받지 않고 feature_required로 끝낸다 · 판정을 못 읽으면 손대지 않는다', () => {
  const t = src('cloud-files/handler.ts');
  const run = t.slice(t.indexOf('async function runJobs(ws: string)'), t.indexOf('async function jobTick('));
  const gate = run.indexOf('rpc/app_workspace_is_full'), loop = run.indexOf('for (let n = 0; n <= JOB_ADD_MAX; n++)');
  assert.ok(gate > 0 && loop > gate, '판정이 줄을 잡기(lease) 전에 있다');
  assert.match(run.slice(gate, loop), /catch \{ log\("job_full_app_unknown"\); return; \}/, '못 읽으면 아무것도 하지 않는다');
  assert.match(run.slice(gate, loop), /origin=eq\.cloud&status=in\.\(queued,running\)[\s\S]*error_code: "feature_required"[\s\S]*return;/, '줄인 작업공간은 끝내고 돌아간다');
  assert.equal(run.slice(gate, loop).includes('stepJob'), false);
});

test('onedrive-photos: 줄인 작업공간의 full 동작은 원드라이브·색인에 닿기 전에 403, 연결·읽기(keep)는 판정 없이 지남, 운영자는 그대로', async () => {
  const H = await import('../../supabase/functions/onedrive-photos/handler.ts');
  const world = (full) => {
    const calls = {full: 0, other: []};
    const admin = {
      auth: {getUser: async () => ({data: {user: {id: OWNER}}, error: null})},
      from(table) {
        if (table === 'app_workspace_members') return {select: () => ({eq: () => ({maybeSingle: async () => ({data: {workspace_id: WS, role: 'owner'}, error: null})})})};
        calls.other.push('db ' + table); throw new Error('unexpected table ' + table);
      },
      rpc(name, args) {
        if (name !== 'app_workspace_is_full') { calls.other.push('rpc ' + name); return Promise.resolve({data: null, error: {message: 'x'}}); }
        calls.full++; assert.deepEqual(args, {p_workspace: WS});
        return Promise.resolve(full instanceof Error ? {data: null, error: {message: 'down'}} : {data: full, error: null});
      },
    };
    const fetch = async (url) => { calls.other.push('fetch ' + new URL(String(url)).origin); return send({}, 500); };
    return {handler: H.createOneDriveHandler(admin, {env, fetch, now: () => Date.parse('2026-12-24T03:00:00Z'), log: () => {}}), calls};
  };
  for (const [action, verdict] of Object.entries(G.SLIM_ACTIONS['onedrive-photos'])) {
    for (const full of [false, null, 'true', new Error('down')]) {
      const w = world(full), r = await post(w.handler, 'onedrive-photos', {action, confirm: true});
      if (verdict === 'full') {
        assert.equal(r.status, 403, action); assert.equal(await errOf(r), 'feature_off', action);
        assert.deepEqual(w.calls.other, [], action + ': 거절 전에 아무 데도 닿지 않는다'); assert.equal(w.calls.full, 1);
      } else { assert.notEqual(await errOf(r), 'feature_off', action); assert.equal(w.calls.full, 0, action + ': keep은 판정을 읽지 않는다'); }
    }
    const w = world(true), r = await post(w.handler, 'onedrive-photos', {action, confirm: true});
    assert.notEqual(await errOf(r), 'feature_off', action + ': 전체 기능 작업공간'); assert.equal(w.calls.full, verdict === 'full' ? 1 : 0);
  }
  // 허용 표 읽기 길(rpc)이 아예 없는 서버 클라이언트도 닫힌 쪽.
  const w = world(true); const {rpc: _drop, ...noRpc} = {rpc: null};
  const bare = H.createOneDriveHandler({auth: {getUser: async () => ({data: {user: {id: OWNER}}, error: null})}, from: () => ({select: () => ({eq: () => ({maybeSingle: async () => ({data: {workspace_id: WS, role: 'owner'}, error: null})})})}), ...noRpc}, {env, fetch: async () => send({}, 500), log: () => {}});
  assert.equal(await errOf(await post(bare, 'onedrive-photos', {action: 'photo-delete', id: 'x', confirm: true})), 'feature_off');
  const unknown = await post(w.handler, 'onedrive-photos', {action: 'no-such-action'});
  assert.equal(unknown.status, 400); assert.equal(await errOf(unknown), 'action_invalid'); assert.equal(w.calls.full, 0);
});

test('photo-looks-drive: 사진 뜻 묶음은 전체 기능 작업공간만 — 드라이브에 닿기 전에 403, 판정 길이 없거나 실패해도 닫힘', async () => {
  const H = await import('../../supabase/functions/photo-looks-drive/handler.ts');
  const VER = (H.LOOKS_VERSION ?? null);
  const world = (fullApp) => {
    const calls = {drive: 0, token: 0};
    const fetch = async (url) => { const u = new URL(String(url)); if (u.origin === SB && u.pathname === '/auth/v1/user') return send({id: OWNER}); calls.drive++; return send({}, 500); };
    const handler = H.createPhotoLooksDriveHandler({env, fetch, log: () => {}, ownerWorkspace: async () => WS, driveToken: async () => { calls.token++; return 't'; }, appRootId: async () => null, ...(fullApp === undefined ? {} : {fullApp})});
    const call = (method, query, body) => handler(new Request(`${SB}/functions/v1/photo-looks-drive?${query}`, {method, headers: {Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json'}, body: body ? JSON.stringify(body) : undefined}));
    return {call, calls};
  };
  const text = src('photo-looks-drive/handler.ts');
  const ver = VER ?? (text.match(/verOk = \(v: unknown\).*?\/\^(.+?)\$\//)?.[0] ? 'v1' : 'v1');
  const tries = [['GET', `action=list&ver=${ver}`], ['GET', `action=get&ver=${ver}&b=0`], ['POST', 'action=put', {ver, b: 0, data: 'AA=='}]];
  for (const fullApp of [undefined, async () => false, async () => null, async () => 'true', async () => { throw new Error('down'); }]) {
    for (const [method, query, body] of tries) {
      const w = world(fullApp), r = await w.call(method, query, body);
      // 요청 모양 검사(400)가 로그인보다 먼저인 길은 그대로 400일 수 있다 — 그 밖에는 403 feature_off이고 어느 쪽이든 드라이브에 닿지 않는다.
      const error = await errOf(r);
      assert.ok(error === 'feature_off' || r.status === 400, `${query}: ${r.status} ${error}`);
      assert.equal(w.calls.drive, 0, query); assert.equal(w.calls.token, 0, query);
    }
  }
  let asked = 0; const w = world(async (ws) => { asked++; assert.equal(ws, WS); return true; });
  for (const [method, query, body] of tries) assert.notEqual(await errOf(await w.call(method, query, body)), 'feature_off', query);
  assert.ok(asked >= 1);
  // 문은 로그인·작업공간 확인 뒤, 드라이브 토큰 앞에 있다.
  assert.match(text, /const workspaceId = await caller\(req\);\s*\n\s*const gate = createSlimGate\("photo-looks-drive"/);
  assert.match(src('photo-looks-drive/index.ts'), /fullApp: async \(workspaceId\) => \{\s*const \{ data, error \} = await admin\.rpc\("app_workspace_is_full", \{ p_workspace: workspaceId \}\);/);
});

// Deno.serve로 바로 도는 세 함수(library-files·document-actions·workspace-drive)는 원문에서 '문이 쓰기보다 앞'임을 본다.
// 동작마다 실제로 거절·통과하는 것은 각 함수의 시험(tests/security/library-files-*.test.mjs, document-actions-*.test.mjs, workspace-drive-*.test.mjs)이 본다.
test('library-files·document-actions·workspace-drive: 모든 동작이 문을 지나고, 문은 Drive·자료 쓰기보다 앞에 있다', () => {
  const lf = src('library-files/index.ts');
  const checked = sorted(all(lf, /slimCheck\(wm\w*\.workspace_id,'([a-z:_-]+)'\)/g));
  assert.deepEqual(checked, ['drive-auto', 'photo', 'photo-brief', 'previous-keep']);
  assert.match(lf, /await slimCheck\(wm\.workspace_id,slimLibraryUploadAction\(\{mode:[^\n]*\}\)\);/);
  const serve = lf.slice(lf.indexOf('Deno.serve('));
  const gateAt = serve.indexOf('slimLibraryUploadAction({');
  for (const later of ['liveReceiveFolder(', 'readUploadFolder(', 'assertAiUserCap(', 'replaceDocument(', "from('app_meetings')", 'canEditProject(']) {
    const at = serve.indexOf(later); assert.ok(at > gateAt, 'library-files: 문이 ' + later + ' 앞');
  }
  for (const [name, call] of [['drive-auto', 'driveToken(wmAuto'], ['previous-keep', 'previousKeep(wmKeep']]) assert.ok(serve.indexOf(`slimCheck(wm${name === 'drive-auto' ? 'Auto' : 'Keep'}.workspace_id,'${name}')`) < serve.indexOf(call), name);

  const da = src('document-actions/index.ts');
  const body = da.slice(da.indexOf('Deno.serve('));
  const front = body.indexOf("} else if (!(await slim.gate.ok(action))) return slimRefused();");
  assert.ok(front > 0);
  assert.ok(body.indexOf("slim.gate.verdict(action) === 'split'") < front);
  for (const a of ['hwp-open', 'html-view', 'document-text', 'brief-start', 'rename-file', 'trash-file', 'dev-inbox', 'dev-made', 'register-drive-file', 'link-event-photo', 'register-basket-attachment', 'delete-many', 'delete']) {
    assert.ok(body.indexOf(`action === '${a}'`, front) > front, 'document-actions: 문이 ' + a + ' 갈림보다 앞');
  }
  assert.ok(body.indexOf("slim.gate.ok('hwp-overwrite')") < body.indexOf('.overwrite(user.id, form)'));
  assert.ok(body.indexOf("slim.gate.ok('hwp-overwrite')") > body.indexOf("form.get('action') !== 'hwp-overwrite'"));

  const wd = src('workspace-drive/index.ts');
  const main = wd.slice(wd.indexOf('Deno.serve('));
  for (const [a, work] of [['drive-place', 'drivePlaceOf('], ['gather-folders', 'gatherOf('], ['drive-mirror', 'driveMirrorOf('], ['upload', 'projectAccess(user.id,projectId,true)'], ['download-token', 'createDownloadToken(']]) {
    const at = main.indexOf(`action==='${a}'`), gate = main.indexOf('slimDenied(user.id,action)', at), did = main.indexOf(work, at);
    assert.ok(at > 0 && gate > at && did > gate, 'workspace-drive: ' + a);
  }
  assert.match(wd, /if\(slimVerdict\('workspace-drive',action\)==='keep'\)return null;/);
});
