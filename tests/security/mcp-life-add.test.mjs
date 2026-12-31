// AI 연결로 식사·식물 사진 기록 올리기(설계 docs/design/mcp-claude-write.md 16절). 모의 응답만(운영·Google·Supabase 접속 없음, 가짜 음식·식물·그림).
// 지키는 것: 비었거나 틀린 칸은 저장하지 않고 모두 알려 줌, DB 확인 전 서버 키·Drive 요청 0건, DB 확인에는 사진·음식·글을 보내지 않음, 앱과 같은 크기 규칙·폴더·저장 모양,
//   저장이 거절되거나 같은 요청이 먼저 저장됐으면 올린 사진 지움, 답에는 정한 칸만.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHandler, LIFE_TOOLS, LIFE_RULE, WRITE_RULE, ATTACH_LIMITS } from '../../supabase/functions/mcp-read/core.mjs';
import { cleanItems } from '../../app/repeat-meal-model.mjs';
import { DIARY_PHOTO_EDGE } from '../../app/diary-data.js';

const SB = 'https://synthetic.supabase.test';
const USER = '50000000-0000-4000-8000-000000000001', WS = '10000000-0000-4000-8000-000000000001';
const ROW = '20000000-0000-4000-8000-000000000001', LOG = '60000000-0000-4000-8000-000000000001', PLANT = '30000000-0000-4000-8000-000000000001';
const VERSION = '2026-12-29T01:00:00.123456+00:00';
const b64u = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
const DELEGATED = `${b64u({ alg: 'none' })}.${b64u({ sub: USER, client_id: 'claude-synthetic', role: 'authenticated' })}.signature-part-xx`;
const LOGIN = `${b64u({ alg: 'none' })}.${b64u({ sub: USER, role: 'authenticated' })}.signature-part-xx`;
const env = { supabaseUrl: SB, anonKey: 'public-anon', resourceUrl: `${SB}/functions/v1/mcp-read` };

// 가짜 JPEG: 머리 구간(찍은 때가 있으면 EXIF)과 크기만 있는 그림.
function jpeg({ width = 1280, height = 960, taken = '', pad = 8, seed = 0 } = {}) {
  const seg = (m, body) => Buffer.concat([Buffer.from([0xff, m, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
  const parts = [Buffer.from([0xff, 0xd8])];
  if (taken) {
    const t = Buffer.alloc(64); t.write('MM\0*', 0, 'latin1'); t.writeUInt32BE(8, 4);
    t.writeUInt16BE(1, 8); t.writeUInt16BE(0x8769, 10); t.writeUInt16BE(4, 12); t.writeUInt32BE(1, 14); t.writeUInt32BE(26, 18);
    t.writeUInt16BE(1, 26); t.writeUInt16BE(0x9003, 28); t.writeUInt16BE(2, 30); t.writeUInt32BE(20, 32); t.writeUInt32BE(44, 36); t.write(taken + '\0', 44, 'latin1');
    parts.push(seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t])));
  }
  parts.push(seg(0xc0, Buffer.from([8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0])), Buffer.from([0xff, 0xda, 0, 2, seed]), Buffer.alloc(pad, 1), Buffer.from([0xff, 0xd9]));
  return Buffer.concat(parts).toString('base64');
}
const food = (x = {}) => ({ name: '가상볶음 1접시', kcal: 420.4, carb_g: 50.55, protein_g: 18, fat_g: 15, ...x });
const meal = (x = {}) => ({ day: '2026-03-01', slot: 'lunch', items: [food()], photos: [jpeg()], ...x });
const plant = (x = {}) => ({ plant: '가상 나무', photos: [jpeg()], ...x });
const M = 'web2_meal_add', P = 'web2_plant_record_add';
const mealRow = { id: ROW, version: VERSION, day: '2026-03-01', slot: 'lunch', items: ['가상볶음 1접시'], total: { kcal: 420, carb_g: 50.6, protein_g: 18, fat_g: 15 }, estimated: true, photos: 1, habit: '식사', again: false, action: 'create' };
const plantRow = { id: ROW, version: VERSION, day: '2026-03-01', photos: 1, plant: { id: PLANT, number: 'P-001', name: '가상 나무' }, again: false, action: 'append' };

function harness({ checks = null, need = null, status = 200, commit = null, member = { workspace_id: WS, role: 'owner' }, connected = true } = {}) {
  const calls = { check: [], drive: [], uploads: [], deleted: [], admin: [], rpc: [] };
  const json = (data, code = 200, headers = {}) => new Response(JSON.stringify(data), { status: code, headers });
  const folder = (id, name, parent) => ({ id, name, mimeType: 'application/vnd.google-apps.folder', ownedByMe: true, trashed: false, parents: [parent], permissions: [{ id: 'me', type: 'user', role: 'owner' }] });
  const folders = [folder('basket-folder', 'Web2 바구니', 'my-root'), folder('notes-folder', '노트 첨부', 'basket-folder')];
  let made = 0;
  const fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method || 'GET', last = decodeURIComponent(u.pathname.split('/').at(-1));
    if (u.pathname === '/auth/v1/oauth/userinfo') return json({ sub: USER });
    if (u.pathname === '/rest/v1/rpc/app_mcp_write') {
      const body = JSON.parse(init.body); calls.check.push({ headers: init.headers, body });
      const answer = checks ? checks[Math.min(calls.check.length, checks.length) - 1] : need || { again: false, log_id: LOG, day: body.p_args.day || '2026-12-29' };
      return json(answer, status);
    }
    if (u.hostname.endsWith('supabase.test')) throw new Error('unexpected ' + u.pathname);
    calls.drive.push(`${method} ${u.pathname}`);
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
  const admin = {
    auth: { getUser: async () => ({ data: {}, error: null }) },
    rpc: async (fn, args) => { if (fn === 'app_workspace_is_full') { (calls.full ??= []).push(args); return { data: true, error: null }; } calls.rpc.push({ fn, args }); return commit || { data: args.p_data.items ? { ...mealRow, photos: args.p_files.length } : plantRow, error: null }; },
    from: (table) => {
      calls.admin.push(table);
      const b = { select: () => b, eq: () => b, is: () => b, maybeSingle: async () => {
        if (table === 'app_workspace_members') return { data: member, error: null };
        if (table === 'public_policy_drive_config') return { data: { google_client_id: 'c', google_client_secret: 's' }, error: null };
        if (table === 'app_drive_connections') return { data: connected ? { google_refresh_token: 'r' } : null, error: null };
        if (table === 'app_drive_settings') return { data: { workspace_id: WS, basket_folder_id: 'basket-folder' }, error: null };
        throw new Error('unexpected table ' + table);
      } };
      b.single = b.maybeSingle; return b;
    },
  };
  return { admin, fetch, calls };
}
async function add(h, tool, args, token = DELEGATED) {
  const { createBasketHandler } = await import('../../supabase/functions/basket-files/handler.ts');
  const res = await createBasketHandler(h.admin, { fetch: h.fetch, log: () => {}, env: { supabaseUrl: SB, anonKey: 'public-anon' } })(new Request(`${SB}/functions/v1/basket-files?action=mcp-attach`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ tool, arguments: args }) }));
  return { status: res.status, body: await res.json() };
}
const untouched = (h) => { assert.deepEqual(h.calls.admin, []); assert.deepEqual(h.calls.drive, []); assert.deepEqual(h.calls.rpc, []); assert.equal(h.calls.full, undefined); };
const needs = async (tool, args) => {
  const h = harness(), r = await add(h, tool, args); untouched(h); assert.equal(h.calls.check.length, 0);
  assert.deepEqual([r.status, r.body.result?.saved, r.body.result?.reason], [200, false, 'NEED_INFO'], JSON.stringify(r.body));
  assert.ok(r.body.result.need.every((n) => n.why)); return r.body.result.need.map((n) => n.field);
};

test('basket-files: 비었거나 틀린 칸은 DB·Drive에 가기 전에 모두 알려 준다(짐작해 채우지 않음)', async () => {
  assert.deepEqual(await needs(M, {}), ['day', 'slot', 'items']);
  assert.deepEqual(await needs(M, meal({ day: '', slot: '', items: [] })), ['day', 'slot', 'items']);
  for (const day of ['어제', '2026-02-30', '2999-01-01', 20260301, null]) assert.deepEqual(await needs(M, meal({ day })), ['day']);
  for (const slot of ['하루', 'day', 'brunch', 3]) assert.deepEqual(await needs(M, meal({ slot })), ['slot']);
  assert.deepEqual(await needs(M, meal({ items: [food({ name: ' ' }), food({ kcal: undefined }), food({ fat_g: 1001 }), food({ protein_g: '18' }), food({ amount: '1접시' }), 'x'] })),
    ['items[0].name', 'items[1].kcal', 'items[2].fat_g', 'items[3].protein_g', 'items[4]', 'items[5].name', 'items[5].kcal', 'items[5].carb_g', 'items[5].protein_g', 'items[5].fat_g']);
  assert.deepEqual(await needs(M, meal({ items: [food({ name: '가'.repeat(41) })] })), ['items[0].name']);
  assert.deepEqual(await needs(M, meal({ items: Array.from({ length: 16 }, () => food()) })), ['items']);
  assert.deepEqual(await needs(M, meal({ estimated: 'yes' })), ['estimated']);
  assert.deepEqual(await needs(P, {}), ['photos', 'plant']);
  assert.deepEqual(await needs(P, plant({ memo: '가'.repeat(1001) })), ['memo']);
  assert.deepEqual(await needs(P, plant({ day: '내일' })), ['day']);
});

test('basket-files: 사진은 앱과 같은 크기 규칙(긴 변 1280px JPEG), 4장·8 MB까지', async () => {
  assert.equal(DIARY_PHOTO_EDGE, 1280);
  for (const photo of [jpeg({ width: 1281 }), jpeg({ height: 2560 }), Buffer.from('\x89PNG\r\n').toString('base64'), '***', 'data:image/jpeg;base64,' + jpeg(), 5, Buffer.from([0xff, 0xd8, 0xff]).toString('base64')]) {
    assert.deepEqual(await needs(M, meal({ photos: [photo] })), ['photos']); assert.deepEqual(await needs(P, plant({ photos: [photo] })), ['photos']);
  }
  assert.deepEqual(await needs(M, meal({ photos: Array.from({ length: 5 }, (_, seed) => jpeg({ seed })) })), ['photos']);
  assert.deepEqual(await needs(M, meal({ photos: [jpeg(), jpeg()] })), ['photos']);
  const h = harness(), half = ATTACH_LIMITS.fileBytes / 2; // 요청 몸통 상한(12 MB) 안에서 합계 8 MB를 넘김
  assert.equal((await add(h, M, meal({ photos: [jpeg({ pad: half }), jpeg({ pad: half, seed: 1 })] }))).body.code, 'TOO_LARGE'); untouched(h);
});

test('basket-files: 일반 로그인 열쇠·모르는 칸·DB 거절은 서버 키·Drive 전에 멈춘다', async () => {
  for (const [tool, args] of [[M, meal()], [P, plant()]]) {
    const login = harness(); assert.equal((await add(login, tool, args, LOGIN)).status, 401); untouched(login); assert.equal(login.calls.check.length, 0);
    const odd = harness(); assert.equal((await add(odd, tool, { ...args, workspace_id: WS })).body.code, 'BAD_INPUT'); untouched(odd);
    for (const code of ['NOT_ALLOWED', 'WRITE_OFF', 'DISCONNECTED', 'LOCKED', 'TOO_MANY', 'RATE_LIMITED']) {
      const h = harness({ status: 403, need: { message: code } }); assert.equal((await add(h, tool, args)).body.code, code); untouched(h);
      assert.equal(h.calls.check[0].headers.Authorization, `Bearer ${DELEGATED}`);
    }
    for (const reason of ['PLANT_AMBIGUOUS', 'WHICH_HABIT']) {
      const h = harness({ need: { need: reason, candidates: [{ id: PLANT, number: 'P-001', name: '가상' }] } }), r = await add(h, tool, args);
      assert.deepEqual([r.status, r.body.result.saved, r.body.result.reason, r.body.result.candidates.length], [200, false, reason, 1]); untouched(h);
    }
  }
});

test('basket-files: 식사 — 앱과 같은 음식 줄·일기 사진 자리, DB 확인에는 음식·사진을 보내지 않는다', async () => {
  const h = harness(), r = await add(h, M, meal({ slot: '점심', photos: [jpeg(), jpeg({ seed: 1, taken: '2026:03:01 12:10:00' })] }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const { p_args } = h.calls.check[0].body; assert.match(p_args.source, /^sha256:[0-9a-f]{64}$/);
  assert.deepEqual({ ...p_args, source: 0, size_bytes: 0 }, { source: 0, photos: 2, size_bytes: 0, day: '2026-03-01', slot: 'lunch' }); assert.doesNotMatch(JSON.stringify(p_args), /가상/);
  const { fn, args } = h.calls.rpc[0]; assert.equal(fn, 'app_mcp_life_commit'); assert.deepEqual([args.p_log_id, args.p_user_id], [LOG, USER]);
  assert.deepEqual(args.p_data, { items: cleanItems([food()]), estimated: true }); // 앱이 저장하는 모양 그대로
  assert.deepEqual(args.p_files.map((f) => [f.drive_file_id, f.file_name, f.mime_type, f.taken_at]), [['uploaded-1', '식사_2026-03-01_점심_1.jpg', 'image/jpeg', undefined], ['uploaded-2', '식사_2026-03-01_점심_2.jpg', 'image/jpeg', '2026-03-01T03:10:00.000Z']]);
  assert.deepEqual(r.body.result, { ok: true, saved: true, again: false, kind: 'meal', id: ROW, version: VERSION, day: '2026-03-01', photos: 2, slot: 'lunch', slot_name: '점심', items: ['가상볶음 1접시'], total: mealRow.total, estimated: true, habit: '식사' });
  // 같은 요청은 같은 지문, 조금이라도 다르면 다른 지문.
  const src = async (args) => { const x = harness(); await add(x, M, args); return x.calls.check[0].body.p_args.source; };
  assert.equal(await src(meal()), await src(meal({ slot: '점심' }))); assert.notEqual(await src(meal()), await src(meal({ items: [food({ kcal: 500 })] }))); assert.notEqual(await src(meal()), await src(meal({ photos: [jpeg({ seed: 2 })] })));
  // 사진 없는 식사는 Drive에 가지 않는다.
  const bare = harness(); assert.equal((await add(bare, M, meal({ photos: undefined, estimated: false }))).body.result.saved, true);
  assert.deepEqual(bare.calls.drive, []); assert.deepEqual(bare.calls.rpc[0].args.p_files, []); assert.equal(bare.calls.rpc[0].args.p_data.estimated, false);
});

test('basket-files: 식물 — 날짜를 비우면 사진에 적힌 날, 서로 다르면 묻는다', async () => {
  const h = harness(), r = await add(h, P, plant({ photos: [jpeg({ taken: '2026:03:02 23:30:00' })], memo: '새잎\r\n둘' }));
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.deepEqual([h.calls.check[0].body.p_args.day, h.calls.check[0].body.p_args.plant], ['2026-03-02', '가상 나무']);
  assert.deepEqual(h.calls.rpc[0].args.p_data, { memo: '새잎\n둘' }); assert.equal(h.calls.rpc[0].args.p_files[0].file_name, '식물_2026-03-02_1.jpg');
  assert.deepEqual(r.body.result, { ok: true, saved: true, again: false, kind: 'plant_record', id: ROW, version: VERSION, day: '2026-03-01', photos: 1, plant: plantRow.plant, action: 'append' });
  assert.deepEqual(await needs(P, plant({ photos: [jpeg({ taken: '2026:03:01 10:00:00' }), jpeg({ taken: '2026:03:02 10:00:00' })] })), ['day']);
  const told = harness(); await add(told, P, plant({ day: '2026-01-05', photos: [jpeg({ taken: '2026:03:01 10:00:00' })] })); assert.equal(told.calls.check[0].body.p_args.day, '2026-01-05');
  const none = harness(); await add(none, P, plant()); assert.equal('day' in none.calls.check[0].body.p_args, false); // 오늘은 DB가 정한다
  // 이름이 없으면 후보를 받으러 DB까지만.
  const who = harness({ need: { need: 'PLANT_MISSING', candidates: [] } }); assert.equal((await add(who, P, plant({ plant: undefined }))).body.result.reason, 'PLANT_MISSING'); untouched(who);
  // 식물 사진은 노트 첨부 폴더, 식사 사진은 일기 사진 폴더로 간다.
  const m = harness(); await add(m, M, meal()); assert.deepEqual([h.calls.uploads[0].parents, m.calls.uploads[0].parents], [['notes-folder'], ['basket-folder']]);
});

test('basket-files: 두 번 보냄·거절·모르는 결과에서 사진이 남거나 사라지지 않는다', async () => {
  const early = harness({ need: { again: true, row: mealRow } }), e = await add(early, M, meal()); assert.deepEqual([e.body.result.saved, e.body.result.again], [true, true]); untouched(early);
  const late = harness({ commit: { data: { ...mealRow, again: true }, error: null } }); assert.equal((await add(late, M, meal())).body.result.again, true); assert.deepEqual(late.calls.deleted, ['uploaded-1']);
  const no = harness({ commit: { data: null, error: { code: 'PT403', message: 'WRITE_OFF' } } }); assert.equal((await add(no, P, plant({ photos: [jpeg(), jpeg({ seed: 1 })] }))).body.code, 'WRITE_OFF'); assert.deepEqual(no.calls.deleted, ['uploaded-1', 'uploaded-2']);
  const full = harness({ commit: { data: null, error: { code: '23514', message: 'REPEAT_ENTRY_DAY_LIMIT' } } }); assert.equal((await add(full, M, meal())).body.code, 'TOO_MANY'); assert.deepEqual(full.calls.deleted, ['uploaded-1']);
  const lost = { data: null, error: { code: '', message: 'fetch failed' } }, first = { again: false, log_id: LOG, day: '2026-03-01' };
  const saved = harness({ commit: lost, checks: [first, { again: true, row: mealRow }] }); assert.equal((await add(saved, M, meal())).body.result.id, ROW); assert.deepEqual(saved.calls.deleted, []);
  const unknown = harness({ commit: lost, checks: [first, first] }); assert.equal((await add(unknown, M, meal())).status, 503); assert.deepEqual(unknown.calls.deleted, []);
  const member = harness({ member: { workspace_id: WS, role: 'member' } }); assert.equal((await add(member, M, meal())).body.code, 'NOT_ALLOWED'); assert.deepEqual(member.calls.drive, []);
  const off = harness({ connected: false }); assert.equal((await add(off, M, meal())).body.code, 'DRIVE_NOT_CONNECTED'); assert.deepEqual(off.calls.rpc, []);
});

async function callEntry(name, args, answer) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    if (url.endsWith('/oauth/userinfo')) return new Response(JSON.stringify({ sub: USER }));
    calls.push({ url, init }); if (answer.lost) throw new Error('lost');
    return new Response(JSON.stringify(answer.body), { status: answer.status || 200 });
  };
  const res = await createHandler({ env, fetchImpl })(new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${DELEGATED}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }));
  const body = res.status === 200 ? await res.json() : {};
  return { status: res.status, calls, result: body.result, error: body.error };
}

test('mcp-read: 도구 셋은 규칙을 적고, 모자란 입력도 그대로 넘겨 답을 받는다', async () => {
  assert.deepEqual(LIFE_TOOLS.map((t) => t.name), ['meal_add', 'plant_record_add', 'outfit_add']);
  for (const t of LIFE_TOOLS) { assert.ok(t.description.includes(WRITE_RULE)); assert.ok(t.description.includes(LIFE_RULE)); assert.equal(t.inputSchema.additionalProperties, false); assert.equal(t.inputSchema.required, undefined); }
  const got = await callEntry('meal_add', { day: '어제' }, { body: { ok: true, result: { ok: false, saved: false, kind: 'meal', reason: 'NEED_INFO', need: [{ field: 'day', why: '날\u202e짜', secret: 1 }] } } });
  assert.equal(got.calls[0].url, `${SB}/functions/v1/basket-files?action=mcp-attach`); assert.equal(got.calls[0].init.headers.Authorization, `Bearer ${DELEGATED}`);
  assert.deepEqual(JSON.parse(got.calls[0].init.body), { tool: M, arguments: { day: '어제' } });
  assert.equal(got.result.isError, undefined); assert.deepEqual(got.result.structuredContent.result, { ok: false, saved: false, kind: 'meal', reason: 'NEED_INFO', need: [{ field: 'day', why: '날짜' }] });
  assert.match(got.result.structuredContent.note, /^저장하지 않았습니다/); assert.equal(got.result.structuredContent.untrusted_text, true);
  const odd = await callEntry('meal_add', { workspace_id: WS }, { body: {} }); assert.equal(odd.error.message, 'unknown argument: workspace_id'); assert.equal(odd.calls.length, 0);
  assert.equal((await callEntry('plant_record_add', { photos: ['A'.repeat(400 * 1024)] }, { body: { ok: true, result: {} } })).status, 200);
});

test('mcp-read: 저장한 답은 정한 칸만, 막힘은 할 일을 적은 코드로', async () => {
  const saved = await callEntry('plant_record_add', plant(), { body: { ok: true, result: { ok: true, saved: true, again: false, kind: 'plant_record', id: ROW, version: VERSION, day: '2026-03-01', photos: 1, action: 'create', plant: { ...plantRow.plant, name: '가상\u200b 나무', props: {} }, secret: 'x' } } });
  assert.deepEqual(saved.result.structuredContent.result, { ok: true, saved: true, again: false, kind: 'plant_record', id: ROW, version: VERSION, day: '2026-03-01', photos: 1, action: 'create', plant: plantRow.plant });
  const twins = await callEntry('plant_record_add', plant(), { body: { ok: true, result: { ok: false, saved: false, reason: 'PLANT_AMBIGUOUS', candidates: [{ id: PLANT, number: 'P-002', name: '쌍둥이', past: false }, { id: ROW, number: null, name: '쌍둥이', past: true }] } } });
  assert.deepEqual(twins.result.structuredContent.result.candidates, [{ id: PLANT, number: 'P-002', name: '쌍둥이' }, { id: ROW, number: null, name: '쌍둥이', past: true }]);
  for (const code of ['LOCKED', 'TOO_MANY', 'TOO_LARGE', 'CHANGED', 'NOT_FOUND', 'NOT_ALLOWED', 'RATE_LIMITED', 'WRITE_OFF', 'DISCONNECTED', 'DRIVE_NOT_CONNECTED', 'UPSTREAM_UNAVAILABLE']) {
    const { result } = await callEntry('meal_add', meal(), { status: 403, body: { ok: false, code } }); assert.equal(result.isError, true); assert.match(result.content[0].text, new RegExp(`^${code}:`));
  }
  assert.match((await callEntry('meal_add', meal(), { lost: true })).result.content[0].text, /^UPSTREAM_UNAVAILABLE: 저장됐는지 알 수 없습니다/);
});

test('DB: 저장 함수는 서버 키에만 열고, 표·정책·표 권한을 바꾸지 않는다', () => {
  const sql = readFileSync(new URL('../../supabase/migrations/20270115000000_mcp_life_add.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  assert.match(sql, /revoke all on function public\.app_mcp_life_commit\([^)]*\) from public, anon, authenticated;/);
  assert.doesNotMatch(sql, /create (table|policy|trigger)|disable row level|grant [^;]* on table|grant [^;]* to (anon|public)\b/i);
  assert.equal((sql.match(/^security definer$/gm) || []).length, 1);
});
