// 사진 장소 이름·지도 열쇠(Edge photo-places, 이슈 #5455) 안전 범위. 네트워크 없음(지어낸 Auth·DB·지도 서비스). 자료는 모두 가짜(가상시·가짜 칸).
// 로그인이 먼저(401) · 위임 열쇠 거절 · 운영자 기능 full_app(403) · 몸통 모양 · 열쇠 없으면 '아직 켜지 않음'이고 세지 않음 · 묻는 것은 DB가 골라 준 칸만 ·
// 칸 가운데만 바깥으로 · 서버 열쇠는 머리글로만 · 답·로그에 열쇠·칸·이름·오류 원문 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const H = await import('../../supabase/functions/photo-places/handler.ts');
const M = await import('../../supabase/functions/photo-places/model.mjs');
const SB = 'https://synthetic.supabase.test', OWNER = 'b0000000-0000-4000-8000-000000000001';
const jwt = p => ['e30', Buffer.from(JSON.stringify(p)).toString('base64url'), 'sig'].join('.');
const TOKEN = jwt({ sub: OWNER, role: 'authenticated' }), DELEGATED = jwt({ sub: OWNER, role: 'authenticated', client_id: 'claude-connector' });
const send = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const part = (types, longText, shortText = longText) => ({ longText, shortText, types });
const KR = { results: [{ addressComponents: [part(['premise'], '1-2'), part(['political', 'sublocality', 'sublocality_level_2'], '가짜동'), part(['political', 'sublocality', 'sublocality_level_1'], '가상구'), part(['administrative_area_level_1', 'political'], '가상특별시'), part(['country', 'political'], '대한민국', 'KR')] }] };
const CELLS = ['wydm9qx', 'wydm9qw', 'wydm9qt'];
const BROWSER = 'synthetic-browser-key-01', SERVER = 'synthetic-server-key-0001';

function harness({ features = ['full_app'], take = b => ({ cells: b.p_cells, left: 200 - b.p_cells.length }), geo = () => send(KR), browser = BROWSER, server = SERVER, mapId = '' } = {}) {
  const calls = { logs: [], geo: [], rpc: [] };
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (u.href === `${SB}/auth/v1/user`) return [TOKEN, DELEGATED].includes(init.headers.Authorization.slice(7)) ? send({ id: OWNER }) : send({}, 401);
    if (u.origin === 'https://geocode.googleapis.com') { calls.geo.push({ url: u.href, headers: init.headers }); return geo(calls.geo.length, u); }
    assert.equal(u.origin, SB);
    assert.equal(init.headers.Authorization, 'Bearer ' + TOKEN, 'DB는 로그인 토큰만');
    const fn = u.pathname.replace('/rest/v1/rpc/', ''), body = JSON.parse(init.body);
    calls.rpc.push([fn, body]);
    if (fn === 'app_my_features') { assert.deepEqual(body, {}); return features instanceof Response ? features : send(features); }
    if (fn === 'app_photo_place_names_take') { const v = take(body); return v instanceof Response ? v : send(v); }
    if (fn === 'app_photo_place_names_put') return send(body.p_names.length);
    throw new Error('unexpected ' + u.pathname);
  };
  const handler = H.createPhotoPlacesHandler({
    env: n => ({ SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'anon-synthetic', MAPS_BROWSER_KEY: browser, MAPS_GEOCODE_KEY: server, MAPS_MAP_ID: mapId })[n], fetch, log: (c, d) => calls.logs.push([c, d]),
  });
  const req = async (body, { token = TOKEN, method = 'POST' } = {}) => {
    const r = await handler(new Request(`${SB}/functions/v1/photo-places`, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' }, body: method === 'POST' ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined }));
    const text = await r.text();
    return { status: r.status, text, body: JSON.parse(text), cache: r.headers.get('cache-control') };
  };
  return { req, calls };
}

test('로그인이 먼저: 없음·틀림·위임 열쇠는 401, 운영자 기능이 없거나 못 읽으면 403 — 지도 열쇠도 이름도 나가지 않음', async () => {
  for (const body of [{ action: 'config' }, { action: 'name', cells: CELLS }]) {
    for (const token of [null, 'bad', DELEGATED]) {
      const h = harness(), r = await h.req(body, { token });
      assert.equal(r.status, 401); assert.deepEqual(h.calls.rpc, []); assert.equal(h.calls.geo.length, 0); assert.doesNotMatch(r.text, /synthetic-/);
    }
    for (const features of [[], ['calls'], null, { full_app: true }, send({}, 500), send({}, 404)]) {
      const h = harness({ features }), r = await h.req(body);
      assert.equal(r.status, 403, JSON.stringify(features)); assert.equal(r.body.error, 'feature_off'); assert.equal(h.calls.geo.length, 0); assert.doesNotMatch(r.text, /synthetic-/);
    }
  }
  assert.equal((await harness().req(null, { method: 'GET' })).status, 405);
});

test('몸통 모양: 모르는 열쇠·칸 모양·21칸·큰 몸통은 400(세지도 묻지도 않음)', async () => {
  const many = Array.from({ length: 21 }, (_, i) => 'wydm9q' + '0123456789bcdefghjkmnpqrs'[i]);
  for (const body of [{}, [], 'x', { action: 'other' }, { action: 'config', workspace_id: OWNER }, { action: 'name' }, { action: 'name', cells: [] }, { action: 'name', cells: 'wydm9qx' }, { action: 'name', cells: ['wydm9'] }, { action: 'name', cells: ['wydm9qa'] }, { action: 'name', cells: [1] }, { action: 'name', cells: many }, { action: 'name', cells: CELLS, workspace_id: OWNER }, { action: 'name', cells: CELLS, pad: 'x'.repeat(2000) }]) {
    const h = harness(), r = await h.req(body);
    assert.ok([400, 413].includes(r.status), JSON.stringify(body).slice(0, 80)); assert.equal(h.calls.geo.length, 0); assert.equal(h.calls.rpc.length, 1);
  }
});

test('config: 브라우저 열쇠만 주고 서버 열쇠는 절대 주지 않는다. 열쇠가 없거나 모양이 틀리면 아직 켜지 않음', async () => {
  const r = await harness().req({ action: 'config' });
  assert.deepEqual(r.body, { ok: true, on: true, names: true, key: BROWSER, map_id: 'DEMO_MAP_ID' }); assert.equal(r.cache, 'no-store'); assert.doesNotMatch(r.text, new RegExp(SERVER));
  assert.equal((await harness({ mapId: 'syntheticmapid01' }).req({ action: 'config' })).body.map_id, 'syntheticmapid01');
  for (const browser of [undefined, '', '  ', 'has space key 123']) {
    assert.deepEqual((await harness({ browser: browser ?? null }).req({ action: 'config' })).body, { ok: true, on: false, names: true });
  }
  assert.deepEqual((await harness({ browser: '', server: '' }).req({ action: 'config' })).body, { ok: true, on: false, names: false });
});

test('name: 열쇠가 없으면 세지 않고 켜지 않음으로 답한다', async () => {
  const h = harness({ server: '' }), r = await h.req({ action: 'name', cells: CELLS });
  assert.deepEqual(r.body, { ok: true, on: false, names: [], left: 0 }); assert.deepEqual(h.calls.rpc.map(c => c[0]), ['app_my_features']); assert.equal(h.calls.geo.length, 0);
});

test('name: DB가 먼저 세고 골라 준 칸만 묻는다. 칸 가운데만 나가고 열쇠는 머리글로만, 받은 이름은 넣는다', async () => {
  const h = harness({ take: b => ({ cells: [b.p_cells[1]], left: 5 }) }), r = await h.req({ action: 'name', cells: [...CELLS, CELLS[0]] });
  assert.deepEqual(r.body, { ok: true, on: true, names: [[CELLS[1], '가상 가상구 가짜동']], left: 5, stopped: false });
  assert.deepEqual(h.calls.rpc.map(c => c[0]), ['app_my_features', 'app_photo_place_names_take', 'app_photo_place_names_put']);
  assert.deepEqual(h.calls.rpc[1][1], { p_cells: CELLS }); assert.deepEqual(h.calls.rpc[2][1], { p_names: [[CELLS[1], '가상 가상구 가짜동']] });
  const at = M.cellCenter(CELLS[1]);
  assert.equal(h.calls.geo.length, 1); assert.equal(h.calls.geo[0].url, `https://geocode.googleapis.com/v4/geocode/location/${at.lat},${at.lon}?languageCode=ko`);
  assert.equal(h.calls.geo[0].headers['X-Goog-Api-Key'], SERVER); assert.equal(h.calls.geo[0].headers['X-Goog-FieldMask'], 'results.addressComponents');
  assert.doesNotMatch(r.text, /synthetic-/);
  const none = harness({ take: () => ({ cells: [], left: 0 }) }), n = await none.req({ action: 'name', cells: CELLS });
  assert.deepEqual(n.body, { ok: true, on: true, names: [], left: 0, stopped: false }); assert.equal(none.calls.geo.length, 0);
});

test('지도 서비스 실패: 못 받은 칸은 넣지 않고, 열쇠·한도 거절이면 거기서 멈춘다. 답·로그에 좌표·칸·이름·열쇠·원문 없음', async () => {
  const cells = Array.from({ length: 20 }, (_, i) => 'wydm9q' + '0123456789bcdefghjkmnpqrs'[i]);
  const stop = harness({ geo: () => send({ error: { message: `key ${SERVER} refused` } }, 429) }), r = await stop.req({ action: 'name', cells });
  assert.deepEqual(r.body, { ok: true, on: true, names: [], left: 180, stopped: true }); assert.equal(stop.calls.geo.length, 5, '첫 묶음에서 멈춤');
  assert.deepEqual(stop.calls.logs, [['geocode_refused', { failed: 5 }]]);
  const some = harness({ geo: n => (n === 1 ? send({}, 500) : n === 2 ? (() => { throw new Error('boom 37.1,127.1 ' + SERVER); })() : n === 3 ? send({ results: 'x' }) : send({})) }), s = await some.req({ action: 'name', cells: cells.slice(0, 4) });
  assert.deepEqual(s.body.names, [[cells[3], '']], '답이 비면 이름 없는 곳으로 기억'); assert.equal(s.body.stopped, false);
  assert.deepEqual(some.calls.logs, [['geocode_failed', { failed: 3 }]]);
  for (const [take, status, error] of [[send({}, 403), 403, 'feature_off'], [send({ message: 'secret detail' }, 500), 503, 'places_unavailable']]) {
    const h = harness({ take: () => take }), x = await h.req({ action: 'name', cells: CELLS });
    assert.equal(x.status, status); assert.deepEqual(x.body, { ok: false, error }); assert.equal(h.calls.geo.length, 0);
  }
});

test('이름 만들기: 나라 안은 시·구·동, 나라 밖은 도시·나라. 길·건물·번지는 넣지 않고 꺾쇠·제어 글자는 뺀다', () => {
  const abroad = list => M.placeName({ results: [{ addressComponents: list }] });
  assert.equal(M.placeName(KR), '가상 가상구 가짜동');
  assert.equal(abroad([part(['administrative_area_level_1'], '가짜도'), part(['locality'], '가짜시'), part(['sublocality_level_1'], '샘구'), part(['sublocality_level_2'], '보기동'), part(['country'], '대한민국', 'KR')]), '가짜시 샘구 보기동');
  assert.equal(abroad([part(['route'], '가짜로'), part(['locality'], '가짜시티'), part(['country'], '가상나라', 'ZZ')]), '가짜시티, 가상나라');
  assert.equal(abroad([part(['country'], '가상나라', 'ZZ')]), '가상나라');
  assert.equal(abroad([part(['locality'], '<b>가짜\u0000시')]), 'b 가짜 시'); assert.equal(M.placeName({}), ''); assert.equal(M.placeName({ results: [] }), '');
  for (const bad of [null, [], 'x', { results: {} }]) assert.equal(M.placeName(bad), null);
  assert.ok(abroad([part(['locality'], '가'.repeat(200)), part(['country'], '나'.repeat(200), 'ZZ')]).length <= 80);
});

test('이름 만들기: 결과마다 언어가 달라도 같은 단계의 한글 이름을 쓴다. 다른 글자 이름이 둘이면 첫 결과 그대로, 한글이 없으면 받은 글자 그대로', () => {
  const many = (...cities) => M.placeName({ results: cities.map(c => ({ addressComponents: [part(['locality'], c), part(['country'], '노르웨이', 'NO')] })) });
  assert.equal(many('Oslo', '오슬로'), '오슬로, 노르웨이'); assert.equal(many('오슬로', 'Oslo'), '오슬로, 노르웨이');
  assert.equal(many('Bergen', 'Oslo', '오슬로'), 'Bergen, 노르웨이'); assert.equal(many('Zzmaeul'), 'Zzmaeul, 노르웨이');
});

test('소스: 서버 키를 읽지 않고, 열쇠는 이름만 있다', () => {
  const src = ['handler.ts', 'index.ts', 'model.mjs'].map(f => readFileSync(new URL('../../supabase/functions/photo-places/' + f, import.meta.url), 'utf8')).join('\n');
  assert.doesNotMatch(src, /SERVICE_ROLE|AIza|[?&]key=/); assert.doesNotMatch(src, /log\([^)]*(?:message|cells|names)\b/);
});
