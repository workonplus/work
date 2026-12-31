// PC 봇이 식사·식물 사진 파일을 그대로 보내는 길(설계 docs/design/mcp-claude-write.md 17절). 모의 응답만(운영·Google·Supabase 접속 없음, 가짜 음식·식물·그림).
// 지키는 것: 표 없이는 DB에도 안 감, 표는 해시로만 넘김·먼저 쓴 것으로 만든 뒤에 몸통을 읽음, 실제 JPEG를 끝까지 봄(이름·머리글을 믿지 않음), 크기 상한, 끊긴 사진 거절,
//   저장은 문지기를 지난 기록 행으로만 사진을 받아 앱과 같은 자리·모양으로, 이미 쓴 사진은 저장하지 않음, base64 길 그대로, 주소로 파일을 받는 칸 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createHandler, LIFE_TOOLS, PHOTO_TOOLS } from '../../supabase/functions/mcp-read/core.mjs';

const SB = 'https://synthetic.supabase.test', USER = '50000000-0000-4000-8000-000000000001', WS = '10000000-0000-4000-8000-000000000001';
const ROW = '20000000-0000-4000-8000-000000000001', LOG = '60000000-0000-4000-8000-000000000001', A = '70000000-0000-4000-8000-000000000001', B = '70000000-0000-4000-8000-000000000002';
const M = 'web2_meal_add', P = 'web2_plant_record_add', O = 'web2_outfit_add', TICKET = 'ab'.repeat(32);
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const KEY = `${b64u({ alg: 'none' })}.${b64u({ sub: USER, client_id: 'pc-bot-synthetic', role: 'authenticated' })}.signature-part-xx`;
const sha = (v) => createHash('sha256').update(v).digest('hex');
const env = { supabaseUrl: SB, anonKey: 'public-anon', resourceUrl: `${SB}/functions/v1/mcp-read` };

// 가짜 JPEG: 크기 조각 + 그림 줄기(FF00·다시 맞추기 표식 포함) + 두 번째 줄기(점점 또렷해지는 사진) + 끝.
function jpeg({ width = 1280, height = 960, pad = 64, seed = 1, taken = '' } = {}) {
  const seg = (m, body) => Buffer.concat([Buffer.from([0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  const parts = [Buffer.from([0xff, 0xd8])];
  if (taken) {
    const t = Buffer.alloc(64); t.write('MM\0*', 0, 'latin1'); t.writeUInt32BE(8, 4);
    t.writeUInt16BE(1, 8); t.writeUInt16BE(0x8769, 10); t.writeUInt16BE(4, 12); t.writeUInt32BE(1, 14); t.writeUInt32BE(26, 18);
    t.writeUInt16BE(1, 26); t.writeUInt16BE(0x9003, 28); t.writeUInt16BE(2, 30); t.writeUInt32BE(20, 32); t.writeUInt32BE(44, 36); t.write(taken + '\0', 44, 'latin1');
    parts.push(seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t])));
  }
  parts.push(seg(0xc2, Buffer.from([8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0])), seg(0xda, Buffer.from([seed])), Buffer.alloc(pad, 7), Buffer.from([0xff, 0x00, 0xff, 0xd0, 5]),
    seg(0xc4, Buffer.from([1, 2, 3])), seg(0xda, Buffer.from([seed])), Buffer.from([9, 9, 0xff, 0xd9]));
  return Buffer.concat(parts);
}

function harness({ photos = [], claim = null, store = null, take = null, check = null, commit = null } = {}) {
  const calls = { order: [], rpc: [], write: [], uploads: [], deleted: [] };
  const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers });
  const folder = (id, name, parent) => ({ id, name, mimeType: 'application/vnd.google-apps.folder', ownedByMe: true, trashed: false, parents: [parent], permissions: [{ id: 'me', type: 'user', role: 'owner' }] });
  const folders = [folder('basket-folder', 'Web2 바구니', 'my-root'), folder('notes-folder', '노트 첨부', 'basket-folder')];
  let made = 0;
  const fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method || 'GET', last = decodeURIComponent(u.pathname.split('/').at(-1));
    if (last === 'userinfo') return json({ sub: USER });
    if (last === 'app_mcp_write') {
      const body = JSON.parse(init.body); calls.write.push({ ...body, auth: init.headers.Authorization }); calls.order.push(body.p_tool);
      if (body.p_tool === 'web2_photo_upload') return photos.code ? json({ message: photos.code }, 403) : json({ photos });
      return json(check || { again: false, log_id: LOG, day: body.p_args.day || '2026-12-29' });
    }
    if (u.hostname.endsWith('supabase.test')) throw new Error('unexpected ' + u.pathname);
    calls.order.push('drive');
    if (u.hostname === 'oauth2.googleapis.com') return json({ access_token: 'synthetic-drive-token' });
    if (u.pathname === '/upload/drive/v3/files') { calls.uploads.push(JSON.parse(init.body)); return new Response('{}', { headers: { location: 'https://www.googleapis.com/upload-session/1' } }); }
    if (u.pathname.startsWith('/upload-session/')) return json({ id: `uploaded-${++made}` });
    if (method === 'DELETE') { calls.deleted.push(last); return new Response(null, { status: 204 }); }
    if (last === 'files') {
      const q = u.searchParams.get('q') || '', name = q.match(/name = '([^']+)'/)?.[1], parent = q.match(/'([^']+)' in parents/)?.[1];
      return json({ files: folders.filter((f) => f.name === name && f.parents.includes(parent === 'root' ? 'my-root' : parent)) });
    }
    const f = folders.find((x) => x.id === last); return f ? json(f) : json({}, 404);
  };
  const row = (args) => ({ id: ROW, version: 'v', day: '2026-03-01', photos: args.p_files.length, again: false, action: 'create', ...(calls.write.some((w) => w.p_tool === O) ? {} : args.p_data.items ? { slot: 'lunch', items: ['가상볶음'], total: {}, estimated: true, habit: '식사' } : { plant: { id: A, number: 'P-001', name: '가상 나무' } }) });
  const answers = {
    app_mcp_photo_claim: () => claim || { data: { photo_id: A } }, app_mcp_photo_store: () => store || { data: { photo_id: A } }, app_mcp_photo_take: () => take,
    app_mcp_life_commit: (a) => commit || { data: row(a) }, app_mcp_life_commit_uploads: (a) => commit || { data: row(a) },
  };
  const admin = {
    auth: { getUser: async () => { throw new Error('login path must not run'); } },
    // 이슈 5561: 폴더 이름의 앱 이름을 고르려고 작업공간 기능을 묻는 읽기는 이 시험이 보는 차례에 넣지 않는다.
    rpc: async (fn, args) => { if (fn === 'app_workspace_is_full') return { data: true, error: null }; calls.rpc.push({ fn, args }); calls.order.push(fn); return { data: null, error: null, ...answers[fn](args) }; },
    from: (table) => {
      const b = { select: () => b, eq: () => b, is: () => b, maybeSingle: async () => ({ error: null, data: {
        app_workspace_members: { workspace_id: WS, role: 'owner' }, public_policy_drive_config: { google_client_id: 'c', google_client_secret: 's' },
        app_drive_connections: { google_refresh_token: 'r' }, app_drive_settings: { workspace_id: WS, basket_folder_id: 'basket-folder' } }[table] }) };
      b.single = b.maybeSingle; return b;
    },
  };
  return { admin, fetch, calls };
}
async function handle(h, req) {
  const { createBasketHandler } = await import('../../supabase/functions/basket-files/handler.ts');
  const res = await createBasketHandler(h.admin, { fetch: h.fetch, log: () => {}, env: { supabaseUrl: SB, anonKey: 'public-anon' } })(req);
  return { status: res.status, body: await res.json() };
}
const send = (h, body, { ticket = TICKET, headers = {}, method = 'POST' } = {}) => handle(h, new Request(`${SB}/functions/v1/basket-files?action=mcp-photo`, {
  method, headers: { ...(ticket === null ? {} : { 'X-Upload-Ticket': ticket }), ...headers }, ...(method === 'GET' ? {} : { body, duplex: 'half' }) }));
const add = (h, tool, args) => handle(h, new Request(`${SB}/functions/v1/basket-files?action=mcp-attach`, {
  method: 'POST', headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ tool, arguments: args }) }));
const fail = (message) => ({ data: null, error: { code: 'P0002', message } });
const ready = (id, bytes, x = {}) => ({ id, state: 'ready', sum: sha(bytes), size_bytes: bytes.length, taken_at: null, ...x });
const food = { name: '가상볶음 1접시', kcal: 420, carb_g: 50, protein_g: 18, fat_g: 15 };
const meal = (x = {}) => ({ day: '2026-03-01', slot: 'lunch', items: [food], photo_ids: [A], ...x });

test('사진 보내기: 표는 해시로만, 표를 먼저 쓴 뒤 그림을 두고 번호를 답한다', async () => {
  const h = harness(), bytes = jpeg({ taken: '2026:03:01 12:10:00' }), r = await send(h, bytes);
  assert.deepEqual([r.status, r.body], [200, { ok: true, photo_id: A, width: 1280, height: 960, size_bytes: bytes.length }]);
  assert.deepEqual(h.calls.order, ['app_mcp_photo_claim', 'app_mcp_photo_store']);
  assert.deepEqual(h.calls.rpc[0].args, { p_hash: sha(TICKET) }); assert.ok(!JSON.stringify(h.calls.rpc).includes(TICKET));
  const kept = h.calls.rpc[1].args; assert.equal(kept.p_hash, sha(TICKET)); assert.deepEqual(Buffer.from(kept.p_data, 'base64'), bytes); assert.equal(kept.p_taken, '2026-03-01T03:10:00.000Z');
  // 큰 사진(8 MB 바로 아래)도 그대로 간다.
  const big = harness(), large = jpeg({ pad: 8 * 1024 * 1024 - 200 }); assert.equal((await send(big, large)).status, 200); assert.equal(sha(Buffer.from(big.calls.rpc[1].args.p_data, 'base64')), sha(large));
  // 그림이 끝난 뒤에 덧붙인 것은 두지 않는다.
  const tail = harness(); await send(tail, Buffer.concat([bytes, Buffer.from('덧붙은 글')])); assert.deepEqual(Buffer.from(tail.calls.rpc[1].args.p_data, 'base64'), bytes);
});

test('사진 보내기: 표가 없거나 모양이 틀리면 DB에도 가지 않는다. 로그인 열쇠로 대신할 수 없다', async () => {
  for (const [opts, code] of [[{ ticket: null }, 'BAD_REQUEST'], [{ ticket: null, headers: { Authorization: `Bearer ${KEY}` } }, 'BAD_REQUEST'], [{ ticket: 'x' }, 'TICKET_BAD'], [{ ticket: TICKET.toUpperCase() }, 'TICKET_BAD'], [{ method: 'GET' }, 'BAD_REQUEST'], [{ headers: { 'Content-Length': String(9 * 1024 * 1024) } }, 'TOO_LARGE']]) {
    const h = harness(), r = await send(h, jpeg(), opts); assert.equal(r.body.code, code); assert.ok(r.body.message); assert.deepEqual(h.calls.order, []);
  }
});

test('사진 보내기: 모르는 표·두 번·시간 지남·끊긴 연결·쓰기 꺼짐·상한은 그 까닭과 할 일을 답한다', async () => {
  for (const [code, status] of [['TICKET_BAD', 401], ['TICKET_USED', 409], ['TICKET_EXPIRED', 410], ['DISCONNECTED', 403], ['WRITE_OFF', 403], ['NOT_ALLOWED', 403]]) {
    const h = harness({ claim: fail(code) }), r = await send(h, jpeg()); assert.deepEqual([r.status, r.body.ok, r.body.code], [status, false, code]); assert.deepEqual(h.calls.order, ['app_mcp_photo_claim']);
    const late = harness({ store: fail(code) }); assert.equal((await send(late, jpeg())).body.code, code);
  }
  assert.equal((await send(harness({ store: fail('RATE_LIMITED') }), jpeg())).status, 429);
  const odd = await send(harness({ claim: { data: null, error: { code: '', message: 'secret inner words' } } }), jpeg()); assert.equal(odd.body.code, 'UPSTREAM_UNAVAILABLE'); assert.ok(!JSON.stringify(odd.body).includes('secret'));
});

test('사진 보내기: 그림이 아닌 파일·큰 그림·끝까지 오지 않은 사진은 두지 않는다(종류 머리글을 믿지 않음)', async () => {
  const whole = jpeg(), headers = { 'Content-Type': 'image/jpeg' };
  const cases = [[Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), 'BAD_IMAGE'], [Buffer.from('<svg onload=x>'), 'BAD_IMAGE'], [Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('not a picture at all')]), 'BAD_IMAGE'],
    [jpeg({ width: 1281 }), 'TOO_WIDE'], [jpeg({ height: 4000 }), 'TOO_WIDE'], [whole.subarray(0, whole.length - 2), 'CUT_OFF'], [whole.subarray(0, 60), 'CUT_OFF'], [Buffer.alloc(0), 'CUT_OFF'], [jpeg({ pad: 8 * 1024 * 1024 }), 'TOO_LARGE']];
  for (const [bytes, code] of cases) {
    const h = harness(), r = await send(h, bytes, { headers }); assert.equal(r.body.code, code, `${code} ${bytes.length}`); assert.ok(!h.calls.order.includes('app_mcp_photo_store'));
  }
  // 받는 도중 연결이 끊김, 적힌 크기보다 적게 옴.
  const torn = harness(), stream = new ReadableStream({ pull(c) { if (!this.n) { this.n = 1; c.enqueue(new Uint8Array(whole.subarray(0, 40))); } else c.error(new Error('gone')); } });
  assert.equal((await send(torn, stream)).body.code, 'CUT_OFF'); assert.deepEqual(torn.calls.order, ['app_mcp_photo_claim']);
  const short = harness(); assert.equal((await send(short, new Blob([whole]).stream(), { headers: { 'Content-Length': String(whole.length + 10) } })).body.code, 'CUT_OFF');
});

test('저장: 사진 번호로도 앱과 같은 자리·이름·모양이고, 문지기를 지난 기록 행으로만 사진을 받는다', async () => {
  const one = jpeg({ taken: '2026:03:02 23:30:00' }), two = jpeg({ seed: 2 }), at = '2026-03-02T14:30:00.000Z';
  const photos = [ready(A, one, { taken_at: at }), ready(B, two)], take = { data: [{ id: A, data: one.toString('base64') }, { id: B, data: two.toString('base64') }] };
  for (const [tool, args, use, name, parent] of [[M, meal({ photo_ids: [A, B] }), 'meal', '식사_2026-03-01_점심_1.jpg', 'basket-folder'], [P, { plant: '가상 나무', photo_ids: [A, B], memo: '새잎' }, 'plant', '식물_2026-03-02_1.jpg', 'notes-folder']]) {
    const h = harness({ photos, take }), r = await add(h, tool, args); assert.equal(r.body.result?.saved, true, JSON.stringify(r.body)); assert.equal(r.body.result.photos, 2);
    assert.deepEqual(h.calls.order.filter((x) => x !== 'drive'), ['web2_photo_upload', tool, 'app_mcp_photo_take', 'app_mcp_life_commit_uploads']); assert.ok(h.calls.order.indexOf('drive') > h.calls.order.indexOf('app_mcp_photo_take'));
    assert.deepEqual([h.calls.write[0].p_args, h.calls.write[0].auth], [{ use, ids: [A, B] }, `Bearer ${KEY}`]); assert.deepEqual([h.calls.write[1].p_args.photos, h.calls.write[1].p_args.size_bytes], [2, one.length + two.length]);
    assert.deepEqual(h.calls.rpc[0].args, { p_log_id: LOG, p_user_id: USER, p_ids: [A, B] });
    const saved = h.calls.rpc[1].args; assert.deepEqual([saved.p_log_id, saved.p_user_id, saved.p_ids], [LOG, USER, [A, B]]);
    assert.deepEqual(saved.p_files[0], { drive_file_id: 'uploaded-1', file_name: name, mime_type: 'image/jpeg', size_bytes: one.length, taken_at: at }); assert.deepEqual(h.calls.uploads[0].parents, [parent]);
    // 같은 사진을 base64로 보낸 것과 저장하는 모양·지문이 똑같다.
    const { photo_ids: _, ...rest } = args, old = harness(); await add(old, tool, { ...rest, photos: [one.toString('base64'), two.toString('base64')] });
    assert.deepEqual(old.calls.order.filter((x) => x !== 'drive'), [tool, 'app_mcp_life_commit']); assert.deepEqual(old.calls.rpc[0].args.p_files, saved.p_files); assert.deepEqual(old.calls.write[0].p_args, h.calls.write[1].p_args);
  }
});

test('저장: 안 온 사진·없는 번호·이미 쓴 사진·잘못된 칸은 저장하지 않고 할 일을 답한다', async () => {
  const bytes = jpeg(), needs = async (h, args, tool = M) => { const r = await add(h, tool, args); assert.deepEqual([r.status, r.body.result?.saved, r.body.result?.reason], [200, false, 'NEED_INFO'], JSON.stringify(r.body)); return r.body.result.need.map((n) => n.field); };
  for (const photo_ids of ['x', null, ['x'], [A, A], [A.toUpperCase().replace('7', 'F')], Array.from({ length: 5 }, (_, i) => A.slice(0, -1) + i)]) { const h = harness(); assert.deepEqual(await needs(h, meal({ photo_ids })), ['photo_ids']); assert.deepEqual(h.calls.order, []); }
  const both = harness(); assert.deepEqual(await needs(both, meal({ photos: [bytes.toString('base64')] })), ['photo_ids']); assert.deepEqual(both.calls.order, []);
  const vague = harness(); assert.deepEqual(await needs(vague, meal({ day: undefined })), ['day']); assert.deepEqual(vague.calls.order, []); // 다른 칸이 모자라면 사진은 묻지도 않는다
  for (const state of ['waiting', 'gone']) { const h = harness({ photos: [{ id: A, state }] }); assert.deepEqual(await needs(h, meal()), ['photo_ids']); assert.deepEqual(h.calls.order, ['web2_photo_upload']); }
  const twins = harness({ photos: [ready(A, bytes), ready(B, bytes)] }); assert.deepEqual(await needs(twins, meal({ photo_ids: [A, B] })), ['photo_ids']);
  const used = harness({ photos: [ready(A, bytes, { state: 'used' })] }); assert.deepEqual(await needs(used, meal()), ['photo_ids']); assert.deepEqual(used.calls.order, ['web2_photo_upload', M]);
  const again = harness({ photos: [ready(A, bytes, { state: 'used' })], check: { again: true, row: { id: ROW } } }), r = await add(again, M, meal()); assert.deepEqual([r.body.result.saved, r.body.result.again], [true, true]);
  for (const code of ['WRITE_OFF', 'DISCONNECTED', 'RATE_LIMITED']) { const h = harness({ photos: { code } }); assert.equal((await add(h, M, meal())).body.code, code); assert.deepEqual(h.calls.rpc, []); }
  // 그사이 다른 기록이 써 버림(받을 때·저장할 때): 올린 파일은 지운다.
  const gone = harness({ photos: [ready(A, bytes)], take: fail('PHOTO_GONE') }); assert.deepEqual(await needs(gone, meal()), ['photo_ids']); assert.ok(!gone.calls.order.includes('drive'));
  const take = { data: [{ id: A, data: bytes.toString('base64') }] }, late = harness({ photos: [ready(A, bytes)], take, commit: fail('PHOTO_GONE') }); assert.deepEqual(await needs(late, meal()), ['photo_ids']); assert.deepEqual(late.calls.deleted, ['uploaded-1']);
  // 확인한 것과 다른 내용이 오면 올리지 않는다.
  const swapped = harness({ photos: [ready(A, bytes)], take: { data: [{ id: A, data: jpeg({ seed: 3 }).toString('base64') }] } }); assert.equal((await add(swapped, M, meal())).status, 503); assert.ok(!swapped.calls.order.includes('drive'));
});

test('입은 옷: 사진 번호·base64 모두 노트 첨부 자리에 올리고 같은 저장 함수로. 날짜가 없으면 짐작하지 않고 DB가 오늘로 정한다. AI는 부르지 않는다', async () => {
  const one = jpeg({ taken: '2026:03:02 23:30:00' }), two = jpeg({ seed: 2 }), at = '2026-03-02T14:30:00.000Z', b64 = [one, two].map((b) => b.toString('base64'));
  const photos = [ready(A, one, { taken_at: at }), ready(B, two)], take = { data: [{ id: A, data: b64[0] }, { id: B, data: b64[1] }] };
  const h = harness({ photos, take }), r = await add(h, O, { photo_ids: [A, B] }), k = r.body.result; assert.deepEqual([k.saved, k.again, k.kind, k.id, k.day, k.photos, k.action], [true, false, 'outfit', ROW, '2026-03-01', 2, 'create']);
  assert.ok(!('plant' in k)); assert.deepEqual(h.calls.order.filter((x) => x !== 'drive'), ['web2_photo_upload', O, 'app_mcp_photo_take', 'app_mcp_life_commit_uploads']); // 낯선 주소(AI 서버 등)를 부르면 가짜 서버가 던진다
  assert.deepEqual(h.calls.write[0].p_args, { use: 'outfit', ids: [A, B] }); const { source, ...asked } = h.calls.write[1].p_args; assert.match(source, /^sha256:[0-9a-f]{64}$/); assert.deepEqual(asked, { photos: 2, size_bytes: one.length + two.length, sums: [sha(one), sha(two)] }); // 사진에 적힌 날(3/2)을 날짜로 넣지 않는다
  const saved = h.calls.rpc[1].args; assert.deepEqual(saved.p_data, {}); assert.deepEqual(saved.p_files[0], { drive_file_id: 'uploaded-1', file_name: '입은옷_2026-12-29_1.jpg', mime_type: 'image/jpeg', size_bytes: one.length, taken_at: at }); assert.deepEqual(h.calls.uploads[0].parents, ['notes-folder']);
  const old = harness(); await add(old, O, { photos: b64, day: '2026-03-01' }); assert.deepEqual(old.calls.order.filter((x) => x !== 'drive'), [O, 'app_mcp_life_commit']); assert.equal(old.calls.write[0].p_args.day, '2026-03-01');
});

test('입은 옷: 이미 올린 사진·사진 없음·틀린 칸·옷장 없음은 Drive에 가지 않고 까닭을 답한다', async () => {
  const bytes = jpeg(), b64 = bytes.toString('base64');
  const again = harness({ photos: [ready(A, bytes, { state: 'used' })], check: { again: true, row: { id: ROW, day: '2026-03-01', photos: 1 } } }), r = await add(again, O, { photo_ids: [A] }); assert.deepEqual([r.body.result.saved, r.body.result.again, r.body.result.day, r.body.result.action], [true, true, '2026-03-01', 'none']); assert.deepEqual(again.calls.rpc, []);
  for (const need of ['SAME_PHOTO_OTHER_DAY', 'SOME_ALREADY', 'NO_WARDROBE']) { const h = harness({ check: { need, candidates: [{ photo: 1, id: ROW, day: '2026-03-01' }] } }), x = await add(h, O, { photos: [b64] }); assert.deepEqual([x.body.result.saved, x.body.result.reason, x.body.result.candidates.length], [false, need, 1]); assert.deepEqual(h.calls.order, [O]); }
  for (const [args, field] of [[{}, 'photos'], [{ photos: [] }, 'photos'], [{ photos: ['AAAA'] }, 'photos'], [{ photos: [b64], day: '2099-01-01' }, 'day'], [{ photos: [b64, b64] }, 'photos'], [{ photos: Array(5).fill(b64) }, 'photos']]) { const h = harness(), x = await add(h, O, args); assert.deepEqual([x.body.result?.reason, x.body.result?.need.map((n) => n.field)], ['NEED_INFO', [field]], JSON.stringify(x.body)); assert.deepEqual(h.calls.order, []); }
  for (const args of [{ photos: [b64], memo: 'x' }, { photos: [b64], url: 'https://example.test/a.jpg' }]) { const h = harness(); assert.equal((await add(h, O, args)).body.code, 'BAD_INPUT'); assert.deepEqual(h.calls.order, []); }
  // 거의 함께 온 같은 사진(저장 함수가 앞의 것을 답함)·거절: 올린 파일은 지운다.
  const twin = harness({ commit: { data: { id: ROW, day: '2026-03-01', photos: 1, again: true } } }); assert.equal((await add(twin, O, { photos: [b64] })).body.result.again, true); assert.deepEqual(twin.calls.deleted, ['uploaded-1']);
  const late = harness({ commit: fail('CHANGED') }); assert.equal((await add(late, O, { photos: [b64] })).body.code, 'CHANGED'); assert.deepEqual(late.calls.deleted, ['uploaded-1']);
});

test('입은 옷: mcp-read는 어디에 저장됐는지, 이미 있던 사진인지, 다른 날에 있는지를 답한다', async () => {
  const say = async (result) => {
    const fetchImpl = async (url) => new Response(JSON.stringify(url.endsWith('/oauth/userinfo') ? { sub: USER } : { ok: true, result }));
    const res = await createHandler({ env, fetchImpl })(new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${KEY}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'outfit_add', arguments: { photo_ids: [A] } } }) }));
    return (await res.json()).result.structuredContent;
  };
  const row = { ok: true, saved: true, again: false, kind: 'outfit', id: ROW, version: 'v', day: '2026-03-01', photos: 1, action: 'create' };
  const made = await say(row); assert.deepEqual([made.result.day, made.result.photos, made.result.place], ['2026-03-01', 1, '옷장 › 코디 달력의 그날(day)']); assert.match(made.note, /되돌릴 수 있습니다/);
  assert.match((await say({ ...row, again: true, action: 'none' })).note, /이미 올린 사진이라 새로 저장하지 않았습니다/);
  const other = await say({ ok: false, saved: false, kind: 'outfit', reason: 'SAME_PHOTO_OTHER_DAY', candidates: [{ photo: 1, id: ROW, day: '2026-03-01' }] }); assert.deepEqual(other.result.candidates, [{ id: ROW, photo: 1, day: '2026-03-01' }]); assert.match(other.note, /다른 날/); assert.ok(!('place' in other.result));
  const tool = LIFE_TOOLS.find((t) => t.name === 'outfit_add'); assert.deepEqual([tool.dbName, tool.annotations.readOnlyHint, Object.keys(tool.inputSchema.properties)], [O, false, ['photos', 'photo_ids', 'day']]); assert.ok(PHOTO_TOOLS[0].inputSchema.properties.use.enum.includes('outfit'));
});

test('mcp-read: 도구는 표와 보내는 방법만 답하고, 주소를 받는 칸이 없다', async () => {
  const call = async (args, answer, status = 200) => {
    const calls = [], fetchImpl = async (url, init = {}) => { if (url.endsWith('/oauth/userinfo')) return new Response(JSON.stringify({ sub: USER })); calls.push({ url, body: JSON.parse(init.body) }); return new Response(JSON.stringify(answer), { status }); };
    const res = await createHandler({ env, fetchImpl })(new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${KEY}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'photo_upload', arguments: args } }) }));
    return { calls, ...(await res.json()) };
  };
  const got = await call({ use: 'meal', count: 1 }, { use: 'meal', expires_at: '2026-12-30T00:05:00Z', tickets: [{ photo_id: A, ticket: TICKET, workspace_id: WS }], secret: 1 });
  assert.deepEqual(got.calls, [{ url: `${SB}/rest/v1/rpc/app_mcp_write`, body: { p_tool: 'web2_photo_upload', p_args: { use: 'meal', count: 1 } } }]);
  assert.deepEqual(got.result.structuredContent.result, { ok: true, use: 'meal', expires_at: '2026-12-30T00:05:00Z', upload_url: `${SB}/functions/v1/basket-files?action=mcp-photo`, uploads: [{ photo_id: A, ticket: TICKET }] });
  assert.match(got.result.structuredContent.how.join('\n'), /X-Upload-Ticket/); assert.ok(!got.result.structuredContent.result.upload_url.includes(TICKET));
  for (const args of [{}, { use: 'note' }, { use: 'meal', count: 5 }, { use: 'meal', ids: [A] }, { use: 'meal', url: 'https://example.test/a.jpg' }]) { const r = await call(args, {}); assert.ok(r.error, JSON.stringify(args)); assert.equal(r.calls.length, 0); }
  for (const code of ['WRITE_OFF', 'DISCONNECTED', 'RATE_LIMITED', 'NOT_ALLOWED']) { const r = await call({ use: 'plant' }, { message: code }, 403); assert.equal(r.result.isError, true); assert.match(r.result.content[0].text, new RegExp(`^${code}:`)); }
  assert.deepEqual(PHOTO_TOOLS.map((t) => t.name), ['photo_upload']); assert.match(PHOTO_TOOLS[0].description, /base64로 옮겨 적지 말고/);
  for (const t of LIFE_TOOLS) { assert.ok(t.inputSchema.properties.photo_ids); assert.ok(t.inputSchema.properties.photos); assert.ok(!Object.keys(t.inputSchema.properties).some((k) => /url|link/.test(k))); }
});

test('DB(입은 옷): 새 함수는 INVOKER·빈 search_path, 다시 만드는 함수의 권한은 그대로, 표·정책·문지기는 바꾸지 않는다', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20270201001000_mcp_outfit_add.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.doesNotMatch(sql, /create (policy|trigger|table)|add column|row level|grant [^;]* on table|grant [^;]* to (anon|public)\b|rtw_|ai-assist/i);
  assert.deepEqual([...sql.matchAll(/create function (\S+?)\([\s\S]*?security (\w+)\s+set search_path = ''/g)].map((m) => [m[1], m[2]]), [['private.app_mcp_w_outfit_same', 'invoker'], ['private.app_mcp_w_outfit_add', 'invoker']]);
  assert.deepEqual([...sql.matchAll(/create or replace function (\S+?)\([\s\S]*?security (\w+)\s+set search_path = ''/g)].filter((m) => m[2] === 'definer').map((m) => m[1]), ['public.app_mcp_life_commit', 'private.app_mcp_w_photo_upload', 'public.app_mcp_photo_take']); // 앞 판에서도 DEFINER이던 셋
  for (const fn of ['app_mcp_life_commit', 'app_mcp_photo_take']) assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon, authenticated;\\s+grant execute on function public\\.${fn}\\([^)]*\\) to service_role;`));
});

test('DB: 새 표는 닫혀 있고, 있는 표·정책·문지기·저장 함수는 바꾸지 않는다', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20270121000000_mcp_photo_upload.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /alter table public\.app_mcp_photo_uploads enable row level security;\s+revoke all on table public\.app_mcp_photo_uploads from public, anon, authenticated, service_role;/);
  assert.doesNotMatch(sql, /create (policy|trigger)|disable row level|grant [^;]* on table|grant [^;]* to (anon|public)\b/i);
  assert.deepEqual([...sql.matchAll(/create or replace function (\S+?)\(/g)].map((m) => m[1]), ['private.app_mcp_write_ext_tools', 'private.app_mcp_write_ext']);
  for (const fn of ['app_mcp_photo_claim', 'app_mcp_photo_store', 'app_mcp_photo_take', 'app_mcp_life_commit_uploads']) assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon, authenticated;\\s+grant execute on function public\\.${fn}\\([^)]*\\) to service_role;`));
});
