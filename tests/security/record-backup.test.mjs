// PRIVACY-백업안내(S66-01): Edge record-backup의 경계를 고정한다. 값은 모두 가짜(운영 값 없음).
// - 로그인·owner 작업공간 하나가 아니면 거절, 작업공간·사용자는 서버가 정함(몸통의 다른 키 거절).
// - 기록 표는 사용자 토큰 + anon 키로만 읽고(서비스 역할 키를 기록 읽기에 쓰지 않음), 모든 읽기에 내 작업공간(프로필은 내 user_id) 조건이 붙는다.
// - 드라이브는 그 작업공간 연결만, '노조+ 백업/날짜' 폴더에 csv·읽기용 문서, 최근 4주만 남기고 오래된 날짜 폴더는 휴지통.
// - 응답·로그에 기록 내용이 실리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const H = await import('../../supabase/functions/record-backup/handler.ts');
const M = await import('../../supabase/functions/record-backup/model.mjs');
const { fakeDrive, fakeFolderStore } = await import('../helpers/fake-drive.mjs');

const SB = 'https://synthetic.supabase.test', ANON = 'anon-synthetic', SERVICE = 'service-synthetic';
const USER = '20000000-0000-4000-8000-000000000001', WS = '10000000-0000-4000-8000-00000000000a', OTHER_WS = '10000000-0000-4000-8000-00000000000b';
const SECRET = '가짜 비밀 노트 본문';

function world({ connected = true, owner = WS, oldDays = [], features = [], more = {}, rootName = null, appRoot = undefined, rootParent = 'root', saved = {} } = {}) {
  const calls = [], logs = [];
  // DRVFIX: 가짜 드라이브(tests/helpers/fake-drive.mjs) — 검색(q)을 실제처럼 풀고, appProperties는 붙인 창구에서만 보인다.
  const drive = fakeDrive({ clientOf: t => t === 'drive-token-full' ? 'full' : 'review' });
  const store = fakeFolderStore(Object.fromEntries(Object.entries(saved).map(([k, v]) => [`${WS}:${k}`, v])));
  let root = null;
  if (rootName || oldDays.length) root = drive.add({ name: rootName || '복둥닷컴 백업', parents: [rootParent], appProperties: { kptu_backup: 'root' } });
  for (const d of oldDays) drive.add({ name: d, parents: [root.id], appProperties: { kptu_backup: 'day', kptu_backup_date: d } });
  const rows = { app_notes: [{ id: 'n1', workspace_id: WS, title: '가짜 노트', body: SECRET }], app_profiles: [{ user_id: USER, display_name: '가짜 이름' }], app_suborganization_updates: [{ id: 'u1', raw_text: '가짜 보고', o: { workspace_id: WS } }], ...more };
  async function fetch(url, init = {}) {
    url = String(url); const method = init.method || 'GET', h = init.headers || {};
    calls.push({ url, method, headers: h, body: init.body });
    if (url === `${SB}/auth/v1/user`) return h.Authorization === 'Bearer good' ? Response.json({ id: USER }) : new Response('{}', { status: 401 });
    if (url === `${SB}/rest/v1/rpc/app_my_features`) return features === 'fail' ? new Response('{}', { status: 500 }) : Response.json(features);
    if (url.startsWith(`${SB}/rest/v1/`)) {
      const u = new URL(url), table = u.pathname.split('/').pop();
      if (method === 'HEAD') return new Response(null, { status: 200, headers: { 'Content-Range': `0-0/${(rows[table] || []).length}` } });
      const only = u.searchParams.get('workspace_id')?.replace(/^eq\./, '');
      const list = (rows[table] || []).filter(r => !only || r.workspace_id === undefined || r.workspace_id === only);
      return Response.json(Number(u.searchParams.get('offset')) > 0 ? [] : list);
    }
    return drive.fetch(url, init);
  }
  let token = 'drive-token-A';
  const handler = H.createRecordBackupHandler({
    env: k => ({ SUPABASE_URL: SB, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE })[k],
    ownerWorkspace: async u => u === USER ? owner : null,
    driveToken: async w => { if (w !== WS) throw Object.assign(new Error('x'), { code: 'drive_failed' }); if (!connected) throw Object.assign(new Error('x'), { code: 'drive_not_connected' }); return token; },
    fetch, now: () => Date.parse('2026-11-18T01:00:00Z'), log: c => logs.push(c), folderStore: store,
    ...(appRoot === undefined ? {} : { appRootId: async w => { assert.equal(w, WS); if (appRoot === 'fail') throw new Error('db'); return appRoot; } }),
  });
  const ask = (action, body, auth = 'Bearer good', method = action === 'status' ? 'GET' : 'POST') => handler(new Request(`${SB}/functions/v1/record-backup?action=${action}`, { method, headers: { Authorization: auth, 'Content-Type': 'application/json' }, body: method === 'POST' && body !== undefined ? JSON.stringify(body) : undefined }));
  return { ask, calls, logs, drive, store, root, useClient: c => { token = c === 'full' ? 'drive-token-full' : 'drive-token-A'; } };
}

test('거절: 로그인 없음·틀린 로그인·owner 아님·모르는 입구·GET·잘못된 몸통', async () => {
  const w = world();
  assert.equal((await w.ask('status', undefined, '')).status, 401);
  assert.equal((await w.ask('status', undefined, 'Bearer bad')).status, 401);
  assert.equal((await world({ owner: null }).ask('status')).status, 403);
  assert.equal((await w.ask('delete')).status, 400);
  assert.equal((await w.ask('status', undefined, 'Bearer good', 'POST')).status, 405);
  assert.equal((await w.ask('run', undefined, 'Bearer good', 'GET')).status, 405);
  for (const body of [null, {}, { kinds: [] }, { kinds: ['nope'] }, { kinds: ['notes', 'notes'] }, { kinds: ['notes'], workspace_id: OTHER_WS }, { kinds: 'notes' }]) {
    const r = await w.ask('run', body); assert.equal(r.status, 400, JSON.stringify(body)); assert.equal((await r.json()).error, 'BAD_KINDS');
  }
  assert.equal(w.drive.files.length, 0, '거절된 요청은 드라이브에 아무것도 만들지 않는다');
});

test('기록 읽기는 사용자 토큰 + anon 키, 내 작업공간 조건만(서비스 역할 키 안 씀)', async () => {
  const w = world({ features: ['telegram', 'calls', 'full_app'] });
  const r = await w.ask('run', { kinds: M.KINDS });
  assert.equal(r.status, 200);
  const reads = w.calls.filter(c => c.url.startsWith(`${SB}/rest/v1/`) && !c.url.startsWith(`${SB}/rest/v1/rpc/`));
  assert.ok(reads.length >= M.CATEGORIES.flatMap(c => c.tables).length);
  for (const c of reads) {
    assert.equal(c.headers.apikey, ANON); assert.equal(c.headers.Authorization, 'Bearer good');
    assert.ok(!JSON.stringify(c.headers).includes(SERVICE));
    const u = new URL(c.url), t = u.pathname.split('/').pop();
    const table = M.CATEGORIES.flatMap(x => x.tables).find(x => x.name === t);
    assert.ok(table, '목록에 없는 표를 읽지 않는다: ' + t);
    if (table.by === 'user') assert.equal(u.searchParams.get('user_id'), `eq.${USER}`);
    else if (table.by === 'join') assert.equal(u.searchParams.get(`${table.alias}.workspace_id`), `eq.${WS}`);
    else assert.equal(u.searchParams.get('workspace_id'), `eq.${WS}`);
    if (t === 'app_feed_items') assert.match(u.searchParams.get('source'), /^eq\.(telegram|call)$/, '업무 소식 표는 종류 조건으로만');
  }
  assert.ok(!JSON.stringify(w.calls).includes(OTHER_WS));
});

test('드라이브: 노조+ 백업/날짜 폴더, csv·읽기용 문서, 같은 날 다시 하면 그날 폴더 교체, 응답·로그에 내용 없음', async () => {
  const w = world({ features: ['nojo_words', 'full_app'] });
  const r = await w.ask('run', { kinds: ['notes', 'reports', 'ledger'] });
  const body = await r.json();
  assert.equal(r.status, 200); assert.equal(body.date, '2026-11-18'); assert.equal(body.count, 3);
  const root = w.drive.files.find(f => f.appProperties?.kptu_backup === 'root');
  assert.equal(root.name, '복둥닷컴 백업'); assert.deepEqual(root.parents, ['root']); // S69-41: 새로 만들 때 늘 새 이름
  assert.equal(root.appProperties.kptu_backup_last_count, '3');
  const day = w.drive.files.find(f => f.appProperties?.kptu_backup === 'day');
  assert.equal(day.name, '2026-11-18'); assert.deepEqual(day.parents, [root.id]);
  const inDay = w.drive.files.filter(f => f.parents?.[0] === day.id);
  assert.ok(inDay.some(f => f.name === '노트 - 노트.csv' && f.content.includes(SECRET)));
  assert.ok(inDay.some(f => f.name === '노트 (읽기용)' && f.mimeType === 'application/vnd.google-apps.document'));
  assert.ok(!inDay.some(f => /^회의/.test(f.name)), '고르지 않은 종류는 넣지 않는다');
  const csv = inDay.find(f => f.name === '조직 보고 · 사업 보고 - 조직 보고.csv').content;
  assert.ok(!csv.includes('"o"') && !/,o\r?\n/.test(csv), '붙여 읽은 부모 칸은 빼고 저장');
  assert.ok(!JSON.stringify(body).includes(SECRET)); assert.ok(!w.logs.join().includes(SECRET));
  await w.ask('run', { kinds: ['notes'] });
  const days = w.drive.files.filter(f => f.appProperties?.kptu_backup === 'day');
  assert.equal(days.filter(f => !f.trashed).length, 1); assert.equal(days.filter(f => f.trashed).length, 1);
});

test('요청 4954: 실패한 자동 백업은 3일 쉬고, 쉬는 동안 기록을 읽지 않는다. 손으로 누른 백업은 바로 하고, 드라이브 문제는 기록을 읽기 전에 멈춘다', async () => {
  const w = world(), readsOf = () => w.calls.filter(c => c.url.startsWith(`${SB}/rest/v1/app_`) && c.method === 'GET').length;
  const fetchDrive = w.drive.fetch; let broken = true;
  w.drive.fetch = (url, init) => broken && /\/upload\//.test(String(url)) ? Promise.resolve(new Response('{}', { status: 500 })) : fetchDrive(url, init);
  assert.equal((await w.ask('run&auto=1', { kinds: ['notes'] })).status, 502);
  const first = readsOf(); assert.ok(first > 0);
  const st = await (await w.ask('status')).json(); assert.equal(st.tried_at, '2026-11-18T01:00:00.000Z'); assert.equal(st.last_at, null);
  const again = await w.ask('run&auto=1', { kinds: ['notes'] });
  assert.equal(again.status, 409); assert.equal((await again.json()).error, 'BACKUP_RESTING'); assert.equal(readsOf(), first, '쉬는 동안 기록을 읽지 않는다');
  broken = false;
  assert.equal((await w.ask('run', { kinds: ['notes'] })).status, 200, '손으로 누르면 바로');
  assert.equal((await w.ask('run&auto=1', { kinds: ['notes'] })).status, 200, '성공 뒤에는 쉬지 않는다');
  const root = w.drive.files.find(f => f.appProperties?.kptu_backup === 'root'); w.drive.perms[root.id] = [{ type: 'anyone' }];
  const before = readsOf(); assert.equal((await w.ask('run', { kinds: ['notes'] })).status, 409); assert.equal(readsOf(), before, '공유가 켜져 있으면 읽지도 않는다');
  const day = 86400000, at = Date.parse('2026-11-18T01:00:00Z'), iso = t => new Date(t).toISOString();
  assert.equal(M.autoResting(iso(at), null, at + 3 * day - 1), true); assert.equal(M.autoResting(iso(at), null, at + 3 * day), false);
  assert.equal(M.autoResting(iso(at), iso(at), at + 1), false); assert.equal(M.autoResting(null, null, at), false);
});

test('최근 4주만 남기고 오래된 날짜 폴더는 휴지통(영구 삭제 없음)', async () => {
  const w = world({ oldDays: ['2026-10-14', '2026-10-21', '2026-10-28', '2026-11-04', '2026-11-11'] });
  await w.ask('run', { kinds: ['notes'] });
  const days = w.drive.files.filter(f => f.appProperties?.kptu_backup === 'day');
  assert.deepEqual(days.filter(f => !f.trashed).map(f => f.appProperties.kptu_backup_date).sort(), ['2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18']);
  assert.ok(!w.calls.some(c => c.method === 'DELETE'));
});

test('드라이브 연결 없음: 상태는 개수만, 실행은 409 DRIVE_NOT_CONNECTED', async () => {
  const w = world({ connected: false });
  const s = await (await w.ask('status')).json();
  assert.equal(s.connected, false); assert.equal(s.last_at, null);
  assert.deepEqual(s.kinds.map(k => k.key), M.KINDS.filter(k => !['mind', 'telegram', 'calls'].includes(k)));
  assert.equal(s.kinds.find(k => k.key === 'notes').count, 1);
  assert.ok(!JSON.stringify(s).includes(SECRET));
  const r = await w.ask('run', { kinds: ['notes'] });
  assert.equal(r.status, 409); assert.equal((await r.json()).error, 'DRIVE_NOT_CONNECTED');
});

test('공유가 걸린 백업 폴더에는 쓰지 않는다', async () => {
  const w = world();
  await w.ask('run', { kinds: ['notes'] });
  const root = w.drive.files.find(f => f.appProperties?.kptu_backup === 'root');
  w.drive.perms[root.id] = [{ type: 'anyone' }];
  const before = w.drive.files.length;
  const r = await w.ask('run', { kinds: ['notes'] });
  assert.equal(r.status, 409); assert.equal((await r.json()).error, 'DRIVE_PUBLIC_SHARING_FOUND');
  assert.equal(w.drive.files.length, before);
});

test('모델: 비밀값 표를 담지 않고, CSV는 수식 시작 글자를 막는다, 자동 차례는 7일', () => {
  const names = M.CATEGORIES.flatMap(c => c.tables.map(t => t.name));
  for (const bad of ['app_drive_connections', 'app_onedrive_connections', 'app_push_devices', 'app_operator_features', 'app_workspace_members']) assert.ok(!names.includes(bad), bad);
  assert.ok(!names.some(n => n.startsWith('app_tg_')), '개인 텔레그램 요약·원문 보관 표는 담지 않는다');
  // 업무 소식·개인 통화 표는 운영자 기능 종류(텔레그램·통화)에만.
  for (const c of M.CATEGORIES) for (const t of c.tables) if (['app_feed_items', 'app_call_personal'].includes(t.name)) assert.ok(['telegram', 'calls'].includes(c.feature), `${c.key}/${t.name}`);
  assert.match(M.toCsv([{ a: '=1+1', b: 'x,"y"' }]), /"'=1\+1","x,""y"""/);
  const now = Date.parse('2026-11-18T00:00:00Z');
  assert.equal(M.autoDue(false, null, now), false); assert.equal(M.autoDue(true, null, now), true);
  assert.equal(M.autoDue(true, '2026-11-12T00:00:00Z', now), false); assert.equal(M.autoDue(true, '2026-11-11T00:00:00Z', now), true);
});

test('함수 입구: verify_jwt=true 신규 함수로 표에 등록, 서비스 역할 키는 기록 읽기에 쓰지 않음', () => {
  const index = readFileSync(new URL('../../supabase/functions/record-backup/index.ts', import.meta.url), 'utf8');
  const handler = readFileSync(new URL('../../supabase/functions/record-backup/handler.ts', import.meta.url), 'utf8');
  assert.match(index, /withWebCors\(createRecordBackupHandler/);
  assert.ok(!/SERVICE_ROLE/.test(handler), 'handler는 서비스 역할 키를 모른다');
  const doc = readFileSync(new URL('../../docs/web2-env6b-edge-source.md', import.meta.url), 'utf8');
  assert.match(doc, /\| 46 \| `record-backup` \|[^\n]*\| \*\*true\*\* \|/);
});

// S68-02·S69-42: 맨 위 폴더 이름 — 새로 만들 때 '복둥닷컴 백업'. 이미 있는 옛 이름('노조+ 백업') 폴더는 같은 폴더(id)를 쓰고 이름만 새 이름으로.
test('S68-02·S69-42: 새로 만드는 백업 폴더 이름, 이미 있는 옛 이름 폴더는 같은 폴더를 쓰고 이름만 바꿈', async () => {
  const fresh = world({ features: ['full_app'] });
  const r = await (await fresh.ask('run', { kinds: ['notes'] })).json();
  const root = fresh.drive.files.find(f => f.appProperties?.kptu_backup === 'root');
  assert.equal(root.name, '복둥닷컴 백업'); assert.equal(r.root_name, '복둥닷컴 백업');
  const rpc = fresh.calls.find(c => c.url === `${SB}/rest/v1/rpc/app_my_features`);
  assert.equal(rpc.method, 'POST'); assert.equal(rpc.headers.apikey, ANON); assert.equal(rpc.headers.Authorization, 'Bearer good');
  assert.ok(!JSON.stringify(rpc.headers).includes(SERVICE), '기능 확인은 로그인 토큰으로(서비스 역할 키 안 씀)');
  const failed = world({ features: 'fail' });
  await failed.ask('run', { kinds: ['notes'] });
  assert.equal(failed.drive.files.find(f => f.appProperties?.kptu_backup === 'root').name, '복둥닷컴 백업', 'S69-41: 확인 실패여도 새로 만들 때는 새 이름');
  const kept = world({ rootName: '노조+ 백업', features: ['full_app'] });
  const k = await (await kept.ask('run', { kinds: ['notes'] })).json();
  const roots = kept.drive.files.filter(f => f.appProperties?.kptu_backup === 'root');
  assert.equal(roots.length, 1, '새 폴더를 만들지 않는다'); assert.equal(roots[0].name, '복둥닷컴 백업'); assert.equal(k.root_name, '복둥닷컴 백업');
  assert.equal(kept.calls.filter(c => c.method === 'PATCH' && /"name"/.test(String(c.body))).length, 1, '이름 바꾸기는 한 번');
  assert.ok(kept.drive.files.some(f => f.appProperties?.kptu_backup === 'day' && f.parents[0] === roots[0].id), '백업은 그 폴더(같은 id) 안에');
  const again = await (await kept.ask('run', { kinds: ['notes'] })).json();
  assert.equal(again.root_name, '복둥닷컴 백업');
  assert.equal(kept.calls.filter(c => c.method === 'PATCH' && /"name"/.test(String(c.body))).length, 1, '새 이름이면 다시 바꾸지 않는다');
  // S68-21: 폴더가 있어도 읽기용 문서 첫 줄의 앱 이름 때문에 기능 확인은 실행마다 한 번(로그인 토큰, 폴더 이름은 그대로).
  assert.equal(kept.calls.filter(c => c.url.includes('/rpc/app_my_features')).length, 2, '기능 확인은 실행마다 한 번');
  const s = await (await kept.ask('status')).json();
  assert.equal(s.folder_name, '복둥닷컴 백업');
  // 같은 자리에 새 이름 폴더가 이미 있으면(사람이 만든 폴더) 합치지 않고 옛 이름 그대로.
  const dup = world({ rootName: '노조+ 백업', features: ['full_app'] });
  dup.drive.files.push({ id: 'person-made', name: '복둥닷컴 백업', parents: ['root'], appProperties: {}, trashed: false });
  const d = await (await dup.ask('run', { kinds: ['notes'] })).json();
  assert.equal(d.root_name, '노조+ 백업');
  assert.ok(!dup.calls.some(c => c.method === 'PATCH' && /"name"/.test(String(c.body))));
});

// S68-21·S69-42: 새로 만드는 읽기용 문서 첫 줄의 앱 이름 — 누구나 '복둥닷컴'(nojo_words·확인 실패여도).
test('S68-21: 백업 읽기용 문서 첫 줄 앱 이름', async () => {
  const docOf = w => w.drive.files.find(f => f.name === '노트 (읽기용)').content;
  const fresh = world({ rootName: '노조+ 백업', features: ['full_app'] });
  await fresh.ask('run', { kinds: ['notes'] });
  assert.match(docOf(fresh), /복둥닷컴에서 내 드라이브에 만든 백업입니다/);
  assert.ok(!/노조/.test(docOf(fresh)), '새 사용자 문서에 노조 글자 없음');
  const nojo = world({ features: ['nojo_words', 'full_app'] });
  await nojo.ask('run', { kinds: ['notes'] });
  assert.match(docOf(nojo), /복둥닷컴에서 내 드라이브에 만든 백업입니다/);
  const failed = world({ features: 'fail' });
  await failed.ask('run', { kinds: ['notes'] });
  assert.match(docOf(failed), /복둥닷컴에서 내 드라이브에 만든 백업입니다/);
  assert.match(M.readableHtml({ label: 'x' }, [], '2026-11-22'), /복둥닷컴에서/, '기본값도 새 이름');
  assert.match(M.readableHtml({ label: 'x' }, [], '2026-11-22', '복둥닷컴'), /복둥닷컴에서/);
});

// S69-22: 백업 맨 위 폴더는 표식으로 찾고, 맨 위 앱 폴더 아래로 옮겨도 같은 폴더(새로 만들지 않음). 새로 만들 때는 맨 위 앱 폴더 아래.
test('S69-22: 맨 위 앱 폴더 아래로 옮겨진 백업 폴더를 그대로 쓰고, 없으면 맨 위 앱 폴더 아래에 만든다', async () => {
  const ROOT = 'app-root-folder-1';
  const moved = world({ appRoot: ROOT, rootName: '노조+ 백업', rootParent: ROOT });
  assert.equal((await moved.ask('run', { kinds: ['notes'] })).status, 200);
  assert.equal(moved.drive.files.filter(f => f.appProperties?.kptu_backup === 'root').length, 1, '새 맨 위 백업 폴더를 또 만들지 않는다');
  const q = moved.calls.find(c => c.url.startsWith('https://www.googleapis.com/drive/v3/files?') && c.method === 'GET');
  assert.match(new URL(q.url).searchParams.get('q'), /\('root' in parents or 'app-root-folder-1' in parents\)/);
  const fresh = world({ appRoot: ROOT });
  assert.equal((await fresh.ask('run', { kinds: ['notes'] })).status, 200);
  assert.deepEqual(fresh.drive.files.find(f => f.appProperties?.kptu_backup === 'root').parents, [ROOT]);
  // 맨 위 앱 폴더를 모르거나 못 읽으면 지금처럼 내 드라이브 맨 위.
  for (const appRoot of [null, 'fail', 'bad id']) {
    const w = world({ appRoot });
    assert.equal((await w.ask('run', { kinds: ['notes'] })).status, 200);
    assert.deepEqual(w.drive.files.find(f => f.appProperties?.kptu_backup === 'root').parents, ['root'], String(appRoot));
  }
});

// 요청 #3648 B2(2026-12-11 사용자 결정): 가족 기록은 누구나 종류로(기본 꺼짐), 텔레그램·통화는 서버 허용 표에 그 기능이 있는 작업공간에서만(기본 꺼짐).
test('B2 status: 가족 기록은 누구나 기본 꺼짐으로, 텔레그램·통화는 운영자 기능이 있을 때만 종류로 보인다', async () => {
  const plain = await (await world().ask('status')).json();
  const keys = plain.kinds.map(k => k.key);
  assert.ok(keys.includes('family')); assert.ok(!keys.includes('telegram') && !keys.includes('calls'));
  assert.equal(plain.kinds.find(k => k.key === 'family').default, false);
  assert.ok(plain.kinds.filter(k => !['family', 'telegram', 'calls'].includes(k.key)).every(k => k.default === true), '기존 종류는 그대로 기본 켜짐');
  const op = await (await world({ features: ['telegram', 'calls', 'family'] }).ask('status')).json();
  for (const key of ['family', 'telegram', 'calls']) assert.equal(op.kinds.find(k => k.key === key)?.default, false, key);
  const onlyCalls = await (await world({ features: ['calls'] }).ask('status')).json();
  assert.ok(onlyCalls.kinds.some(k => k.key === 'calls') && !onlyCalls.kinds.some(k => k.key === 'telegram'));
  const failed = await (await world({ features: 'fail' }).ask('status')).json();
  assert.ok(!failed.kinds.some(k => ['telegram', 'calls'].includes(k.key)), '기능을 못 읽으면 운영자 종류는 뺀다');
});

test('B2 run: 운영자 기능이 없는 작업공간이 텔레그램·통화를 보내면 서버가 거절(화면 숨김만으로 막지 않음)', async () => {
  for (const [features, kinds] of [[[], ['telegram']], [[], ['calls']], [['calls'], ['telegram']], ['fail', ['notes', 'calls']], [['family'], ['telegram']]]) {
    const w = world({ features });
    const r = await w.ask('run', { kinds });
    assert.equal(r.status, 400, JSON.stringify([features, kinds])); assert.equal((await r.json()).error, 'BAD_KINDS');
    assert.equal(w.drive.files.length, 0);
    assert.ok(!w.calls.some(c => c.url.includes('/rest/v1/app_feed_items') || c.url.includes('/rest/v1/app_call_personal')), '거절되면 표를 읽지 않는다');
  }
});

test('B2 run: 가족 기록·텔레그램·통화를 고르면 사용자 토큰으로 내 작업공간 행만 읽어 드라이브에 담는다', async () => {
  const w = world({ features: ['telegram', 'calls'] });
  const r = await w.ask('run', { kinds: ['family', 'telegram', 'calls'] });
  assert.equal(r.status, 200);
  const reads = w.calls.filter(c => c.url.startsWith(`${SB}/rest/v1/app_`));
  const names = reads.map(c => new URL(c.url).pathname.split('/').pop() + '?' + (new URL(c.url).searchParams.get('source') || ''));
  assert.deepEqual([...new Set(names)].sort(), ['app_call_personal?', 'app_family_notes?', 'app_feed_items?eq.call', 'app_feed_items?eq.telegram']);
  for (const c of reads) { assert.equal(c.headers.Authorization, 'Bearer good'); assert.equal(new URL(c.url).searchParams.get('workspace_id'), `eq.${WS}`); }
  const day = w.drive.files.find(f => f.appProperties?.kptu_backup === 'day');
  const inDay = w.drive.files.filter(f => f.parents?.[0] === day.id).map(f => f.name).sort();
  assert.deepEqual(inDay, ['가족 기록 (읽기용)', '가족 기록 - 가족 기록.csv', '텔레그램 정리 (읽기용)', '텔레그램 정리 - 텔레그램 소식.csv', '통화 정리 (읽기용)', '통화 정리 - 개인 통화.csv', '통화 정리 - 업무 통화.csv']);
  // 기능 확인은 실행마다 한 번(종류 판정과 폴더 이름이 같은 답을 씀).
  assert.equal(w.calls.filter(c => c.url.endsWith('/rpc/app_my_features')).length, 1);
});

// MINDBAK(2026-12-25 사용자 결정): 생활 › 휴식 칸에 적은 것도 고르면 담는다. 가족 기록과 같은 모양(기본 꺼짐), 그 칸이 있는 전체 기능 작업공간에서만.
test('MINDBAK: 휴식은 전체 기능 작업공간에만 기본 꺼짐으로 보이고, 고르면 내 줄만 드라이브에 담는다', async () => {
  const MIND = ['app_mind_controls', 'app_mind_moods', 'app_mind_pauses', 'app_mind_texts'];
  const full = await (await world({ features: ['full_app'] }).ask('status')).json();
  assert.deepEqual(full.kinds.filter(k => k.key === 'mind').map(k => [k.label, k.default]), [['휴식', false]]);
  for (const features of [[], ['calls'], 'fail']) {
    const w = world({ features });
    assert.ok(!(await (await w.ask('status')).json()).kinds.some(k => k.key === 'mind'), JSON.stringify(features));
    const r = await w.ask('run', { kinds: ['mind'] });
    assert.equal(r.status, 400); assert.equal((await r.json()).error, 'BAD_KINDS');
    assert.ok(!w.calls.some(c => c.url.includes('/rest/v1/app_mind_')), '거절되면 표를 읽지 않는다');
    assert.equal(w.drive.files.length, 0);
  }
  const mine = '가짜 받은 말', theirs = '남의 가짜 말';
  const w = world({ features: ['full_app'], more: {
    app_mind_pauses: [{ id: 'p1', workspace_id: WS, said: mine }, { id: 'p2', workspace_id: OTHER_WS, said: theirs }],
    app_mind_moods: [{ workspace_id: WS, day: '2026-12-24', words: ['calm'] }, { workspace_id: OTHER_WS, day: '2026-12-24', line: theirs }],
  } });
  const r = await w.ask('run', { kinds: ['mind'] }), out = await r.json();
  assert.equal(r.status, 200); assert.equal(out.count, 2, '내 줄 둘만 센다');
  const reads = w.calls.filter(c => c.url.startsWith(`${SB}/rest/v1/app_`));
  assert.deepEqual([...new Set(reads.map(c => new URL(c.url).pathname.split('/').pop()))].sort(), MIND);
  for (const c of reads) { assert.equal(c.headers.Authorization, 'Bearer good'); assert.equal(c.headers.apikey, ANON); assert.equal(new URL(c.url).searchParams.get('workspace_id'), `eq.${WS}`); }
  const day = w.drive.files.find(f => f.appProperties?.kptu_backup === 'day');
  assert.deepEqual(w.drive.files.filter(f => f.parents?.[0] === day.id).map(f => f.name).sort(), ['휴식 (읽기용)', '휴식 - 내 말 · 담은 말.csv', '휴식 - 두 칸 적기.csv', '휴식 - 잠깐 멈춤.csv', '휴식 - 하루 낱말.csv'].sort());
  const sent = w.calls.filter(c => c.url.includes('/upload/drive/')).map(c => String(c.body)).join('');
  assert.ok(sent.includes(mine) && !sent.includes(theirs), '남의 줄은 파일에 없다');
  assert.ok(!(JSON.stringify(out) + JSON.stringify(w.logs)).includes(mine), '응답·로그에 내용 없음');
});

// 요청 #3648 B3(2026-12-11 사용자 결정): 오늘 기준 4주가 지난 날짜 폴더만, 앱이 만든 것만 휴지통으로.
test('B3: 날짜로 고른다 — 며칠 연달아 백업해도 4주 안의 폴더는 지우지 않는다', async () => {
  const days = ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-17', '2026-10-21', '2026-10-22'];
  const w = world({ oldDays: days });
  const body = await (await w.ask('run', { kinds: ['notes'] })).json();
  assert.equal(body.trim_failed, 0);
  const all = w.drive.files.filter(f => f.appProperties?.kptu_backup === 'day');
  assert.deepEqual(all.filter(f => f.trashed).map(f => f.appProperties.kptu_backup_date), ['2026-10-21'], '정확히 4주 지난 것(그보다 앞선 것)만');
  assert.equal(all.filter(f => !f.trashed).length, days.length, '4주 안의 9개 + 오늘 1개는 그대로');
});

test('B3: 사람이 넣은 파일이 있는 오래된 날짜 폴더는 두고 앱이 만든 파일만 휴지통, 표식 없는 폴더는 건드리지 않음', async () => {
  const w = world({ oldDays: ['2026-10-01', '2026-10-02'] });
  const [a, b] = w.drive.files.filter(f => f.appProperties?.kptu_backup === 'day');
  w.drive.files.push({ id: 'app-csv', name: '노트 - 노트.csv', parents: [a.id], appProperties: { kptu_backup: 'file' }, trashed: false });
  w.drive.files.push({ id: 'person-file', name: '내가 넣은 메모', parents: [a.id], appProperties: {}, trashed: false });
  w.drive.files.push({ id: 'app-doc', name: '노트 (읽기용)', parents: [b.id], appProperties: { kptu_backup: 'file' }, trashed: false });
  // 사람이 만든 날짜 이름 폴더(표식 없음)는 목록에 오지도 않는다.
  w.drive.files.push({ id: 'person-folder', name: '2026-09-01', parents: [w.root.id], appProperties: {}, trashed: false });
  const body = await (await w.ask('run', { kinds: ['notes'] })).json();
  assert.equal(body.trim_failed, 0);
  const byId = id => w.drive.files.find(f => f.id === id);
  assert.equal(a.trashed, false, '사람 파일이 든 폴더는 남긴다');
  assert.equal(byId('app-csv').trashed, true, '그 안의 앱 파일만 휴지통');
  assert.equal(byId('person-file').trashed, false, '사람이 넣은 파일은 그대로');
  assert.equal(b.trashed, true, '앱 파일만 든 폴더는 폴더째');
  assert.equal(byId('person-folder').trashed, false);
  assert.ok(!w.calls.some(c => c.method === 'DELETE'), '영구 삭제 없음');
});

test('B3 모델: foldersToTrash는 날짜(오늘 − 4주 이하)로만, trashPlan은 앱 표식 파일만', () => {
  const f = d => ({ id: d, appProperties: { kptu_backup: 'day', kptu_backup_date: d } });
  const list = [f('2026-11-18'), f('2026-10-21'), f('2026-10-22'), f('2026-09-01'), { id: 'x', appProperties: { kptu_backup: 'day', kptu_backup_date: 'nope' } }];
  assert.deepEqual(M.foldersToTrash(list, '2026-11-18').map(x => x.id), ['2026-09-01', '2026-10-21']);
  for (const bad of [undefined, '', '2026/11/18', 'x']) assert.deepEqual(M.foldersToTrash(list, bad), [], String(bad));
  assert.deepEqual(M.trashPlan([]), { folder: true, files: [] });
  assert.deepEqual(M.trashPlan([{ id: 'a', appProperties: { kptu_backup: 'file' } }]), { folder: true, files: [] });
  assert.deepEqual(M.trashPlan([{ id: 'a', appProperties: { kptu_backup: 'file' } }, { id: 'p' }]), { folder: false, files: ['a'] });
});

// DRVFIX(사용자 12/15): 구글 창구가 바뀌어 옛 표식이 안 보여도 새 백업 폴더를 만들지 않는다. 폴더는 저장한 id로, 못 찾으면 실패+알림, 백업은 한 번에 하나.
test('DRVFIX 12/11 재현: 옛 창구가 만든 백업 폴더를 새 창구가 표식으로 못 봐도 같은 이름 하나를 채택(새 폴더 없음)하고 id를 저장', async () => {
  const w = world({ appRoot: 'SyntheticAppRoot0001' });
  // 옛 창구(review)로 만든 맨 위 백업 폴더와 지난주 날짜 폴더 — 표식은 review 창구 appProperties에만.
  const old = w.drive.add({ id: 'OldBackupFolder0001', name: '복둥닷컴 백업', parents: ['SyntheticAppRoot0001'], appPropsBy: { review: { kptu_backup: 'root', kptu_backup_last_at: '2026-11-17T00:00:00.000Z', kptu_backup_last_count: '5' } } });
  w.useClient('full');
  const s = await (await w.ask('status')).json();
  assert.equal(s.folder_name, '복둥닷컴 백업'); assert.equal(s.folder_error, null);
  assert.deepEqual(w.store.saved, {}, '상태 보기는 저장하지 않는다');
  const r = await w.ask('run', { kinds: ['notes'] });
  assert.equal(r.status, 200);
  const roots = w.drive.files.filter(f => f.mimeType === 'application/vnd.google-apps.folder' && /백업$/.test(f.name) && !f.trashed);
  assert.deepEqual(roots.map(f => f.id), [old.id], '맨 위 백업 폴더는 원래 것 하나');
  assert.equal(w.store.saved[`${WS}:backup_folder_id`], old.id, '원래 폴더 id를 저장');
  const day = w.drive.files.find(f => f.name === '2026-11-18');
  assert.deepEqual(day.parents, [old.id]);
  // 상태 값(마지막 백업 시각)은 이제 어느 창구에서나 보이는 공개 속성에도 적힌다 → 다시 옛 창구로 돌아가도 보인다.
  assert.equal(old.properties.kptu_backup_last_count, '1');
  w.useClient('review');
  const s2 = await (await w.ask('status')).json();
  assert.equal(s2.last_count, 1); assert.equal(s2.folder_name, '복둥닷컴 백업');
  assert.equal(w.store.log.filter(([k]) => k === 'get').length > 0, true);
});

test('DRVFIX: 저장한 백업 폴더가 휴지통·없어짐이면 새로 만들지 않고 409 BACKUP_FOLDER_GONE, 상태는 folder_error로 알림', async () => {
  for (const trashed of [true, null]) {
    const w = world({ saved: { backup_folder_id: 'SavedBackupFolder01' } });
    if (trashed) w.drive.add({ id: 'SavedBackupFolder01', name: '복둥닷컴 백업', trashed: true, appProperties: { kptu_backup: 'root' } });
    w.drive.add({ name: '복둥닷컴 백업', parents: ['root'] }); // 같은 이름 다른 폴더가 있어도 바꿔 쓰지 않는다
    const before = w.drive.files.length;
    const r = await w.ask('run', { kinds: ['notes'] });
    assert.equal(r.status, 409); assert.equal((await r.json()).error, 'BACKUP_FOLDER_GONE');
    assert.equal(w.drive.files.length, before, '드라이브에 아무것도 만들지 않는다');
    const s = await (await w.ask('status')).json();
    assert.equal(s.ok, true); assert.equal(s.folder_error, 'BACKUP_FOLDER_GONE'); assert.equal(s.last_at, null);
    assert.equal(w.store.locks.size, 0, '실패해도 잠금은 푼다');
  }
});

test('DRVFIX: 저장 id가 없고 같은 이름 백업 폴더가 둘이면 고르지 않고 409 BACKUP_FOLDER_AMBIGUOUS(만들지 않음)', async () => {
  const w = world({ appRoot: 'SyntheticAppRoot0001' });
  w.drive.add({ name: '복둥닷컴 백업', parents: ['SyntheticAppRoot0001'] });
  w.drive.add({ name: '노조+ 백업', parents: ['root'] });
  const before = w.drive.files.length;
  const r = await w.ask('run', { kinds: ['notes'] });
  assert.equal(r.status, 409); assert.equal((await r.json()).error, 'BACKUP_FOLDER_AMBIGUOUS');
  assert.equal(w.drive.files.length, before); assert.deepEqual(w.store.saved, {});
  assert.equal((await (await w.ask('status')).json()).folder_error, 'BACKUP_FOLDER_AMBIGUOUS');
});

test('DRVFIX: 백업은 작업공간마다 한 번에 하나 — 동시에 두 번 누르면 하나만 돌고 다른 하나는 409 BACKUP_BUSY', async () => {
  const w = world();
  const [a, b] = await Promise.all([w.ask('run', { kinds: ['notes'] }), w.ask('run', { kinds: ['notes'] })]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  assert.equal((await (a.status === 409 ? a : b).json()).error, 'BACKUP_BUSY');
  const live = w.drive.files.filter(f => !f.trashed && f.mimeType === 'application/vnd.google-apps.folder');
  assert.equal(live.filter(f => f.appProperties?.kptu_backup === 'root').length, 1);
  assert.equal(live.filter(f => f.appProperties?.kptu_backup === 'day').length, 1);
  assert.equal(w.store.locks.size, 0, '끝나면 잠금을 푼다');
  assert.equal((await w.ask('run', { kinds: ['notes'] })).status, 200, '풀린 뒤에는 다시 된다');
  // 다른 실행이 잡고 있으면 드라이브·기록 표를 건드리지 않고 바로 끝낸다.
  w.store.locks.set(`${WS}:record_backup`, 'held');
  const reads = w.calls.length;
  const busy = await w.ask('run', { kinds: ['notes'] });
  assert.equal(busy.status, 409);
  assert.ok(!w.calls.slice(reads).some(c => c.url.includes('/rest/v1/app_notes') || c.url.includes('googleapis')));
});

test('표 읽기와 파일 올리기는 4개씩 함께 하고, 결과 차례를 지키며, 실패하면 남은 것을 시작하지 않는다', async () => {
  const { pool } = await import('../../supabase/functions/record-backup/handler.ts');
  let now = 0, peak = 0;
  const out = await pool(Array.from({ length: 20 }, (_, i) => i), async i => { now++; peak = Math.max(peak, now); await new Promise(r => setTimeout(r, 2)); now--; return i * 2; });
  assert.equal(peak, 4); assert.deepEqual(out, Array.from({ length: 20 }, (_, i) => i * 2));
  let started = 0;
  await assert.rejects(pool(Array.from({ length: 20 }, (_, i) => i), async i => { started++; await new Promise(r => setTimeout(r, 1)); if (i === 1) throw new Error('x'); }));
  await new Promise(r => setTimeout(r, 20)); assert.ok(started < 12, String(started));
});

test('이슈 5561 tables: 화면이 직접 읽을 표 목록 — 내 작업공간 조건뿐, 기록·개수·드라이브는 보지 않고, 운영자 기능 종류는 빠진다', async () => {
  for (const features of [[], 'fail', ['full_app', 'calls', 'telegram']]) {
    const w = world({ connected: false, features });
    const r = await w.ask('tables', undefined, 'Bearer good', 'GET'), body = await r.json();
    assert.equal(r.status, 200);
    const want = M.availableCategories(Array.isArray(features) ? features : null);
    assert.deepEqual(body.kinds.map(k => k.key), want.map(c => c.key));
    assert.deepEqual(body.kinds.flatMap(k => k.tables.map(t => t.name)), want.flatMap(c => c.tables.map(t => t.name)));
    for (const t of body.kinds.flatMap(k => k.tables)) {
      const q = new URLSearchParams(t.path.split('?')[1]);
      assert.ok([...q].some(([k, v]) => /(^|\.)workspace_id$/.test(k) && v === `eq.${WS}`) || q.get('user_id') === `eq.${USER}`, t.path);
      assert.ok(!q.has('limit') && !q.has('offset'));
    }
    assert.deepEqual(w.calls.map(c => c.url.replace(SB, '')), ['/auth/v1/user', '/rest/v1/rpc/app_my_features']);
  }
  const w = world();
  assert.equal((await w.ask('tables', undefined, '', 'GET')).status, 401);
  assert.equal((await world({ owner: null }).ask('tables', undefined, 'Bearer good', 'GET')).status, 403);
  assert.equal((await w.ask('tables', {}, 'Bearer good', 'POST')).status, 405);
});

test('이슈 5561: 전체 기능이 없는 작업공간의 백업 폴더와 문서 첫 줄은 WORK ON+ — 이미 복둥닷컴 백업이 된 폴더는 되돌리지 않고 그대로 쓴다', async () => {
  const docOf = w => w.drive.files.find(f => f.name === '노트 (읽기용)').content;
  for (const [rootName, want] of [[null, 'WORK ON+ 백업'], ['노조+ 백업', 'WORK ON+ 백업'], ['WORK ON+ 백업', 'WORK ON+ 백업'], ['복둥닷컴 백업', '복둥닷컴 백업']]) {
    const w = world({ rootName, features: ['nojo_words'] });
    const r = await (await w.ask('run', { kinds: ['notes'] })).json();
    const roots = w.drive.files.filter(f => f.appProperties?.kptu_backup === 'root');
    assert.equal(roots.length, 1, '새 폴더를 하나 더 만들지 않는다'); assert.equal(roots[0].name, want); assert.equal(r.root_name, want);
    assert.match(docOf(w), /WORK ON\+에서 내 드라이브에 만든 백업입니다/); assert.doesNotMatch(docOf(w), /복둥/);
  }
  // 기능을 못 읽으면 이미 있는 폴더 이름을 바꾸지 않는다.
  const failed = world({ rootName: 'WORK ON+ 백업', features: 'fail' });
  assert.equal((await (await failed.ask('run', { kinds: ['notes'] })).json()).root_name, 'WORK ON+ 백업');
});
