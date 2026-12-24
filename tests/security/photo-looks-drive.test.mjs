// 사진 뜻 숫자 묶음 드라이브 보관(Edge photo-looks-drive, DBSIZE125 PR-B 1단계) 안전 범위. 네트워크 없음(지어낸 Auth·지어낸 드라이브).
// 로그인(401)·위임 열쇠(401)·owner 하나(403)·드라이브 연결 없음(409) · 작업공간은 서버가 정함(요청 값 안 읽음) ·
// 처음 넣을 때만 맨 위 앱 폴더 아래 표식 폴더를 만듦 · 같은 조각은 바꿔 쓰기(두 벌 안 만듦) · 넣은 바이트 그대로 읽힘 ·
// 모양이 틀린 조각(판·머리·길이·번호 구간)은 받지 않음 · 표식 폴더 둘이면 409 · 깨진 파일은 주지 않음(422) · 로그에 코드만 · DB 쓰기 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const H = await import('../../supabase/functions/photo-looks-drive/handler.ts');
const M = await import('../../supabase/functions/photo-looks-drive/model.mjs');

const SB = 'https://synthetic.supabase.test', FN = `${SB}/functions/v1/photo-looks-drive`;
const WS = 'a0000000-0000-4000-8000-000000000001', OWNER = 'b0000000-0000-4000-8000-000000000001', OTHER_WS = 'a0000000-0000-4000-8000-000000000009';
const VER = 'clip:1';

// 폰 Store.encode와 같은 모양(PLK1 · 판 길이 · 판 · 차원 · 수 · [번호 · dim바이트]…, 큰 끝 먼저).
function part(ver, dim, rows) {
  const v = new TextEncoder().encode(ver);
  const buf = new Uint8Array(4 + 1 + v.length + 8 + rows.length * (8 + dim));
  const view = new DataView(buf.buffer);
  buf.set([0x50, 0x4c, 0x4b, 0x31], 0); buf[4] = v.length; buf.set(v, 5);
  view.setInt32(5 + v.length, dim); view.setInt32(9 + v.length, rows.length);
  let o = 13 + v.length;
  for (const [id, fill] of rows) { view.setBigInt64(o, BigInt(id)); buf.fill(fill & 0xff, o + 8, o + 8 + dim); o += 8 + dim; }
  return buf;
}
const b64 = u8 => Buffer.from(u8).toString('base64');
const respond = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const jwt = payload => ['e30', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'sig'].join('.');
const USER_TOKEN = jwt({ sub: OWNER, role: 'authenticated' });

function harness({ owner = true, connected = true, root = 'rootApp1', extraFolder = false } = {}) {
  const files = new Map(); let seq = 0;
  const calls = { logs: [], driveFor: [], writes: 0, creates: 0, patches: 0 };
  const add = f => { const id = 'f' + (++seq); files.set(id, { id, trashed: false, owner: 'me', modifiedTime: new Date(Date.UTC(2026, 11, 17, 0, 0, seq)).toISOString(), ...f }); return id; };
  if (extraFolder) { add({ name: 'x', mime: 'folder', parents: ['root'], appProperties: { kptu_looks: 'folder' } }); add({ name: 'y', mime: 'folder', parents: ['root'], appProperties: { kptu_looks: 'folder' } }); }
  const match = (f, q) => {
    if (f.trashed) return false;
    const props = f.appProperties || {};
    for (const [, k, v] of q.matchAll(/appProperties has \{ key='([^']+)' and value='([^']*)' \}/g)) if (props[k] !== v) return false;
    const par = q.match(/^'([^']+)' in parents/);
    if (par && !(f.parents || []).includes(par[1])) return false;
    if (q.includes("mimeType='application/vnd.google-apps.folder'") && f.mime !== 'folder') return false;
    return true;
  };
  const fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method || 'GET';
    if (u.href === `${SB}/auth/v1/user`) {
      const auth = init.headers.Authorization;
      return auth === `Bearer ${USER_TOKEN}` || auth?.startsWith('Bearer eyJ') || auth?.startsWith('Bearer e30') ? respond({ id: OWNER }) : respond({}, 401);
    }
    assert.equal(init.headers.Authorization, 'Bearer drive-token-for-' + WS, 'only the server-chosen workspace drive connection');
    if (u.origin + u.pathname === 'https://www.googleapis.com/drive/v3/files' && method === 'GET') {
      const q = u.searchParams.get('q');
      return respond({ files: [...files.values()].filter(f => match(f, q)).map(f => ({ id: f.id, size: String(f.bytes?.length ?? 0), modifiedTime: f.modifiedTime, appProperties: f.appProperties })) });
    }
    if (u.origin + u.pathname === 'https://www.googleapis.com/drive/v3/files' && method === 'POST') {
      const m = JSON.parse(init.body); calls.creates++;
      return respond({ id: add({ name: m.name, mime: 'folder', parents: m.parents, appProperties: m.appProperties, description: m.description }) });
    }
    let r = u.pathname.match(/^\/drive\/v3\/files\/([^/]+)$/);
    if (r && method === 'GET' && u.searchParams.get('alt') === 'media') {
      const f = files.get(r[1]); return f ? new Response(f.bytes) : respond({}, 404);
    }
    if (u.pathname === '/upload/drive/v3/files' && method === 'POST') {
      calls.writes++;
      const raw = Buffer.from(init.body), boundary = init.headers['Content-Type'].split('boundary=')[1];
      const s = raw.toString('latin1'), metaStart = s.indexOf('\r\n\r\n') + 4, metaEnd = s.indexOf(`\r\n--${boundary}`, metaStart);
      const meta = JSON.parse(s.slice(metaStart, metaEnd));
      const dataStart = s.indexOf('\r\n\r\n', metaEnd) + 4, dataEnd = s.lastIndexOf(`\r\n--${boundary}--`);
      return respond({ id: add({ name: meta.name, parents: meta.parents, appProperties: meta.appProperties, bytes: new Uint8Array(raw.subarray(dataStart, dataEnd)) }) });
    }
    r = u.pathname.match(/^\/upload\/drive\/v3\/files\/([^/]+)$/);
    if (r && method === 'PATCH') { calls.writes++; calls.patches++; const f = files.get(r[1]); f.bytes = new Uint8Array(init.body); return respond({ id: f.id }); }
    throw new Error('unexpected ' + method + ' ' + u.href);
  };
  const handler = H.createPhotoLooksDriveHandler({
    env: n => ({ SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'anon-synthetic' })[n],
    ownerWorkspace: async uid => (owner && uid === OWNER ? WS : null),
    driveToken: async ws => { calls.driveFor.push(ws); if (!connected) throw Object.assign(new Error('x'), { code: 'drive_not_connected' }); return 'drive-token-for-' + ws; },
    appRootId: async ws => (ws === WS ? root : null),
    fullApp: async ws => ws === WS, // 이슈 #5071: 이 시험의 작업공간은 전체 기능(full_app). 줄인 작업공간의 거절은 slim-gate-actions.test.mjs
    fetch, log: c => calls.logs.push(c),
  });
  const req = (method, query, { body, token = USER_TOKEN } = {}) => handler(new Request(`${FN}?${query}`, {
    method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }));
  return { req, files, calls };
}
const read = async res => ({ status: res.status, body: await res.json() });

test('login, delegated key, owner, drive connection are all checked before any drive call', async () => {
  const h = harness();
  assert.equal((await read(await h.req('GET', `action=list&ver=${VER}`, { token: null }))).status, 401);
  assert.equal((await read(await h.req('POST', 'action=put', { token: null, body: { ver: VER, b: 0, data: b64(part(VER, 4, [[1, 1]])) } }))).status, 401);
  const delegated = jwt({ sub: OWNER, role: 'authenticated', client_id: 'claude-connector' });
  assert.equal((await read(await h.req('GET', `action=list&ver=${VER}`, { token: delegated }))).status, 401);
  assert.deepEqual(h.calls.driveFor, []);
  const n = harness({ owner: false });
  assert.deepEqual(await read(await n.req('GET', `action=list&ver=${VER}`)), { status: 403, body: { ok: false, error: 'FORBIDDEN' } });
  const d = harness({ connected: false });
  assert.deepEqual(await read(await d.req('GET', `action=list&ver=${VER}`)), { status: 409, body: { ok: false, error: 'DRIVE_NOT_CONNECTED' } });
});

test('workspace comes from the server, never from the request', async () => {
  const h = harness();
  await h.req('POST', `action=put&workspace_id=${OTHER_WS}`, { body: { ver: VER, b: 0, data: b64(part(VER, 4, [[5, 1]])), workspace_id: OTHER_WS } });
  await h.req('GET', `action=list&ver=${VER}&workspace_id=${OTHER_WS}`);
  assert.deepEqual([...new Set(h.calls.driveFor)], [WS]);
});

test('no folder yet: list is empty, get is 404, nothing is created by reading', async () => {
  const h = harness();
  assert.deepEqual(await read(await h.req('GET', `action=list&ver=${VER}`)), { status: 200, body: { parts: [] } });
  assert.equal((await read(await h.req('GET', `action=get&ver=${VER}&b=0`))).status, 404);
  assert.equal(h.files.size, 0);
});

test('put makes the marked visible folder under the top app folder once, then writes and replaces parts; get returns the same bytes', async () => {
  const h = harness();
  const p0 = part(VER, 8, [[1, 3], [2047, 9]]), p3 = part(VER, 8, [[3 * 2048 + 5, 7]]);
  assert.deepEqual(await read(await h.req('POST', 'action=put', { body: { ver: VER, b: 0, data: b64(p0) } })), { status: 200, body: { ok: true } });
  assert.deepEqual(await read(await h.req('POST', 'action=put', { body: { ver: VER, b: 3, data: b64(p3) } })), { status: 200, body: { ok: true } });
  const folders = [...h.files.values()].filter(f => f.mime === 'folder');
  assert.equal(folders.length, 1);
  assert.deepEqual(folders[0].parents, ['rootApp1']);
  assert.equal(folders[0].name, M.FOLDER_NAME);
  assert.deepEqual(folders[0].appProperties, { kptu_looks: 'folder' });
  assert.ok(folders[0].description.includes('지워도 사진은 그대로'));
  const listed = await read(await h.req('GET', `action=list&ver=${VER}`));
  assert.deepEqual(listed.body.parts, [{ b: 0, size: p0.length }, { b: 3, size: p3.length }]);
  assert.ok(!JSON.stringify(listed.body).includes('"f'), 'no drive file ids in the answer');
  const got = await read(await h.req('GET', `action=get&ver=${VER}&b=3`));
  assert.equal(got.status, 200); assert.equal(got.body.data, b64(p3));
  // 같은 조각 다시 넣기 → 바꿔 쓰기(두 벌 안 만듦)
  const p0b = part(VER, 8, [[1, 4]]);
  await h.req('POST', 'action=put', { body: { ver: VER, b: 0, data: b64(p0b) } });
  assert.equal(h.calls.patches, 1);
  assert.equal([...h.files.values()].filter(f => f.appProperties?.kptu_looks === 'part').length, 2);
  assert.equal((await read(await h.req('GET', `action=get&ver=${VER}&b=0`))).body.data, b64(p0b));
  // 다른 판은 따로
  assert.deepEqual((await read(await h.req('GET', `action=list&ver=clip:2`))).body.parts, []);
  assert.equal(h.calls.creates, 1, 'folder created once');
  for (const c of h.calls.logs) assert.match(c, /^[A-Z_]+$/);
});

test('without a top app folder the marked folder goes to the top of my drive', async () => {
  const h = harness({ root: null });
  await h.req('POST', 'action=put', { body: { ver: VER, b: 0, data: b64(part(VER, 2, [[0, 1]])) } });
  assert.deepEqual([...h.files.values()].find(f => f.mime === 'folder').parents, ['root']);
});

test('wrong-shaped parts are refused and nothing is written', async () => {
  const h = harness();
  const bad = {
    'other model version': part('clip:2', 4, [[1, 1]]),
    'photo outside this part range': part(VER, 4, [[2048, 1]]),
    'negative photo number': part(VER, 4, [[-1, 1]]),
    'cut short': part(VER, 4, [[1, 1]]).subarray(0, 20),
    'not PLK1': Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]),
  };
  for (const [why, bytes] of Object.entries(bad)) {
    assert.deepEqual(await read(await h.req('POST', 'action=put', { body: { ver: VER, b: 0, data: b64(bytes) } })), { status: 400, body: { ok: false, error: 'BAD_PART' } }, why);
  }
  for (const body of [{ ver: 'Bad Ver', b: 0, data: b64(part(VER, 4, [])) }, { ver: VER, b: -1, data: b64(part(VER, 4, [])) }, { ver: VER, b: 1.5, data: 'x' }, { ver: VER, b: 0, data: 'not base64!' }]) {
    assert.equal((await read(await h.req('POST', 'action=put', { body }))).status, 400);
  }
  assert.equal(h.calls.writes, 0); assert.equal(h.files.size, 0);
  assert.equal((await read(await h.req('GET', `action=get&ver=${VER}&b=abc`))).status, 400);
  assert.equal((await read(await h.req('DELETE', `action=put`))).status, 405);
});

test('two marked folders: stop (409) instead of guessing or making a third', async () => {
  const h = harness({ extraFolder: true });
  assert.deepEqual(await read(await h.req('POST', 'action=put', { body: { ver: VER, b: 0, data: b64(part(VER, 2, [[0, 1]])) } })), { status: 409, body: { ok: false, error: 'LOOKS_FOLDER_AMBIGUOUS' } });
  assert.equal(h.calls.creates, 0);
});

test('a part changed by hand in Drive is not handed back (422) — the phone recomputes that range', async () => {
  const h = harness();
  await h.req('POST', 'action=put', { body: { ver: VER, b: 0, data: b64(part(VER, 2, [[0, 1]])) } });
  const f = [...h.files.values()].find(x => x.appProperties?.kptu_looks === 'part');
  f.bytes = new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9]);
  assert.equal((await read(await h.req('GET', `action=get&ver=${VER}&b=0`))).status, 422);
});

test('model: names, base64 limits, bucket parsing', () => {
  assert.equal(M.partName('clip:1', 12), 'looks-clip_1-000012.bin');
  assert.equal(M.parseBucket('0'), 0); assert.equal(M.parseBucket('007'), null); assert.equal(M.parseBucket('-1'), null); assert.equal(M.parseBucket('1e3'), null);
  assert.equal(M.fromBase64('A'.repeat(Math.ceil(M.MAX_PART_BYTES / 3) * 4 + 4)), null);
  const p = part(VER, 768, Array.from({ length: 2048 }, (_, i) => [i, i]));
  assert.ok(p.length < M.MAX_PART_BYTES, 'a full part of 2048 photos at 768 numbers fits');
  assert.deepEqual(M.parsePart(M.fromBase64(M.toBase64(p)), VER, 0), { dim: 768, n: 2048 });
});

test('source boundaries: no DB writes, no new Google scope, no secrets, registered as a new verify_jwt=true function', () => {
  const src = ['handler.ts', 'index.ts', 'model.mjs'].map(f => readFileSync(new URL(`../../supabase/functions/photo-looks-drive/${f}`, import.meta.url), 'utf8')).join('\n');
  const all = src.replace(/\/\/.*$/gm, '');
  // 이슈 #5071: DB 함수 호출은 읽기 전용 판정 하나(app_workspace_is_full)뿐이다. 그 한 줄만 빼고 본다.
  const FULL_READ = 'admin.rpc("app_workspace_is_full", { p_workspace: workspaceId })';
  assert.equal(all.split(FULL_READ).length - 1, 1);
  const code = all.replace(FULL_READ, '');
  assert.doesNotMatch(code, /\.(insert|update|upsert|delete|rpc)\(|\/rest\/v1\//);
  assert.doesNotMatch(code, /scope|client_secret|Deno\.env\.get\("(?!SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_ANON_KEY)/);
  assert.doesNotMatch(code, /drive\.appdata|appDataFolder/);
  const doc = readFileSync(new URL('../../docs/web2-env6b-edge-source.md', import.meta.url), 'utf8');
  assert.match(doc, /\| 52 \| `photo-looks-drive` \|[^\n]*\| 배포 대기 \| 없음\(첫 배포 전\) \| \*\*true\*\* \|/);
});
