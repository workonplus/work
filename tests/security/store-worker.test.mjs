import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {openD1} from '../helpers/d1-sqlite.mjs';
import {createWorker, sumOf, APP_ORIGIN, SECRET_HEADER, LIMITS} from '../../cloudflare/store/worker.mjs';
import {STORE_ORIGIN} from '../../cloudflare/web2-csp.mjs';
import * as APP from '../../app/photo-thumbs-store.js';
const H = await import('../../supabase/functions/store-copy/handler.ts');

// 이슈 #5560(설계 docs/design/big-data-off-supabase.md 7~9절): 작은 사진 저장 Worker와 그것을 채우는 Edge store-copy. 네트워크 없음 — 열쇠·번호·그림은 모두 지어낸 것이다.
const {subtle} = webcrypto, read = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const ISSUER = 'https://auth.example.test/auth/v1', SB = 'https://synthetic.supabase.test', SECRET = 'synthetic-store-secret-0123456789abcdef';
const OWNER = '10000000-0000-4000-8000-000000000001', OTHER = '10000000-0000-4000-8000-000000000002', WS = '20000000-0000-4000-8000-000000000001', WS2 = '20000000-0000-4000-8000-000000000002';
const NOW = Date.parse('2027-01-01T03:00:00Z'), T = NOW / 1000;
const b64 = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const pair = await subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']), stranger = await subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const JWK = {...await subtle.exportKey('jwk', pair.publicKey), kid: 'k1', alg: 'ES256', use: 'sig'};
async function token(claims = {}, {head = {}, key = pair.privateKey} = {}) {
  const text = `${b64({alg: 'ES256', kid: 'k1', typ: 'JWT', ...head})}.${b64({iss: ISSUER, sub: OWNER, aud: 'authenticated', role: 'authenticated', exp: T + 3600, iat: T - 10, ...claims})}`;
  return `${text}.${Buffer.from(await subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, key, Buffer.from(text))).toString('base64url')}`;
}
const pic = n => Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(30, n)]).toString('base64'), key = n => `pictureFile${n}--abc123`;
function setup({env = {}} = {}) {
  const db = openD1({schema: 'cloudflare/store/schema.sql'}), net = [];
  const worker = createWorker({now: () => NOW, fetchImpl: async url => { net.push(String(url)); return Response.json({keys: [JWK]}); }});
  const all = {DB: db, AUTH_ISSUER: ISSUER, OWNER_ID: OWNER, INGEST_SECRET: SECRET, ...env};
  const send = req => worker.fetch(req, all);
  const call = async (path, body, headers = {}, method = 'POST') => {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    const res = await send(new Request(`https://store.example.test${path}`, {method, headers: {'Content-Type': 'application/json', ...(method === 'POST' ? {'Content-Length': String(Buffer.byteLength(text))} : {}), ...headers}, ...(method === 'POST' ? {body: text} : {})}));
    const out = await res.text(); return {status: res.status, headers: res.headers, text: out, body: out ? JSON.parse(out) : null};
  };
  const put = (path, body, headers = {[SECRET_HEADER]: SECRET}) => call(path, {user: OWNER, ws: WS, ...body}, headers);
  const get = async (keys, claims, opt, origin = APP_ORIGIN) => call('/thumbs/get', {keys}, {Authorization: `Bearer ${await token(claims, opt)}`, ...(origin ? {Origin: origin} : {})});
  return {db, net, call, put, get, send};
}
const rows = (...n) => ({rows: n.map(i => ({key: key(i), image: pic(i)}))});

test('읽기: 주인의 로그인 열쇠만. 서명·발급자·대상·만료·역할이 하나라도 다르거나 다른 사람·AI 연결 열쇠면 401', async () => {
  const s = setup(); await s.put('/thumbs/put', rows(1, 2));
  const ok = await s.get([key(1), key(9)]);
  assert.equal(ok.status, 200); assert.deepEqual(ok.body.rows, [{key: key(1), image: pic(1)}]);
  for (const [claims, opt] of [[{sub: OTHER}], [{iss: 'https://evil.test/auth/v1'}], [{aud: 'anon'}], [{role: 'service_role'}], [{exp: T - 60}], [{exp: undefined}], [{is_anonymous: true}], [{client_id: 'some-ai'}], [{}, {key: stranger.privateKey}], [{}, {head: {alg: 'none'}}], [{}, {head: {alg: 'HS256'}}], [{}, {head: {kid: 'k2'}}]]) {
    const got = await s.get([key(1)], claims, opt); assert.equal(got.status, 401, JSON.stringify([claims, opt?.head])); assert.ok(!got.text.includes('UklGR'));
  }
  assert.equal((await s.call('/thumbs/get', {keys: [key(1)]}, {Origin: APP_ORIGIN})).status, 401);
  assert.equal((await s.call('/thumbs/get', {keys: [key(1)]}, {Origin: APP_ORIGIN, [SECRET_HEADER]: SECRET})).status, 401, '넣기 비밀값으로는 그림을 못 읽는다');
});
test('작업공간은 화면이 고르지 못한다: 서버가 적어 둔 짝으로만 묶고, 보낸 작업공간 칸은 거절', async () => {
  const s = setup(); await s.put('/thumbs/put', rows(1));
  s.db.sql.prepare('insert into thumbs (ws, key, image, at) values (?, ?, ?, 1)').run(WS2, key(5), pic(5));
  assert.deepEqual((await s.get([key(1), key(5)])).body.rows.map(r => r.key), [key(1)]);
  const auth = {Authorization: `Bearer ${await token()}`, Origin: APP_ORIGIN};
  assert.equal((await s.call('/thumbs/get', {keys: [key(5)], ws: WS2}, auth)).status, 400);
  const empty = setup(); assert.deepEqual((await empty.get([key(1)])).body.rows, [], '짝을 적기 전에는 아무것도 없다');
});
test('출처: 앱 주소와 정확히 같을 때만', async () => {
  const s = setup(); await s.put('/thumbs/put', rows(1));
  for (const origin of ['https://bokdoong.com.evil.test', 'https://www.bokdoong.com', 'http://bokdoong.com', 'https://workonplus.com', 'null', '']) assert.equal((await s.get([key(1)], {}, {}, origin)).status, 403, origin);
  const pre = await s.call('/thumbs/get', '', {Origin: APP_ORIGIN}, 'OPTIONS'); assert.equal(pre.status, 204); assert.equal(pre.headers.get('Access-Control-Allow-Origin'), APP_ORIGIN); assert.equal(pre.headers.get('Access-Control-Allow-Credentials'), null);
  assert.equal((await s.call('/thumbs/put', '', {Origin: APP_ORIGIN}, 'OPTIONS')).status, 405, '넣기 문은 브라우저에 열지 않는다');
});
test('넣기: 비밀값만. 브라우저·로그인 열쇠가 붙거나 정한 주인이 아니면 거절, 비밀값을 안 정했으면 늘 닫힘', async () => {
  const s = setup(), body = rows(1);
  for (const path of ['/thumbs/put', '/thumbs/drop', '/thumbs/list', '/wipe']) {
    assert.equal((await s.put(path, body, {})).status, 401, path); assert.equal((await s.put(path, body, {[SECRET_HEADER]: SECRET + 'x'})).status, 401);
    assert.equal((await s.put(path, body, {[SECRET_HEADER]: SECRET, Origin: APP_ORIGIN})).status, 401); assert.equal((await s.put(path, body, {[SECRET_HEADER]: SECRET, Authorization: 'Bearer x'})).status, 401);
    assert.equal((await s.put(path, {...body, user: OTHER})).status, 403);
  }
  assert.equal((await setup({env: {INGEST_SECRET: ''}}).put('/thumbs/put', body, {[SECRET_HEADER]: ''})).status, 401);
  assert.equal((await setup({env: {INGEST_SECRET: 'short'}}).put('/thumbs/put', body, {[SECRET_HEADER]: 'short'})).status, 401);
  assert.equal((await setup({env: {OWNER_ID: ''}}).put('/thumbs/put', body)).status, 503);
  assert.equal(s.db.sql.prepare('select count(*) as n from thumbs').get().n, 0);
});
test('모양: 이름·그림·장수가 정한 것과 다르면 묶음 전체를 받지 않는다', async () => {
  const s = setup(), bad = [{rows: []}, {rows: [{key: 'short', image: pic(1)}]}, {rows: [{key: key(1), image: 'x'.repeat(40)}]}, {rows: [{key: key(1), image: pic(1), more: 1}]}, {rows: [{key: key(1), image: pic(1)}, {key: key(1), image: pic(2)}]}, {rows: [{key: key(1), image: 'UklGR' + 'A'.repeat(LIMITS.image)}]}, {rows: Array.from({length: LIMITS.put + 1}, (_, i) => ({key: key(i), image: pic(1)}))}, {rows: [{key: "a' or 1=1 --xx", image: pic(1)}]}];
  for (const b of bad) assert.equal((await s.put('/thumbs/put', b)).status, 400, JSON.stringify(b).slice(0, 80));
  assert.equal((await s.get(Array.from({length: LIMITS.get + 1}, (_, i) => key(i)))).status, 400);
  assert.equal((await s.call('/thumbs/put', '{', {[SECRET_HEADER]: SECRET})).status, 400); assert.equal((await s.call('/thumbs/put', 'x'.repeat(1300 * 1024), {[SECRET_HEADER]: SECRET})).status, 413);
  assert.equal((await s.call('/', {})).status, 404); assert.equal((await s.call('/thumbs/get', '', {Origin: APP_ORIGIN}, 'GET')).status, 405);
  assert.equal(s.db.sql.prepare('select count(*) as n from thumbs').get().n, 0);
});
test('같은 그림을 다시 넣으면 쓰지 않는다(하루 쓰기 한도), 지우기·모두 지우기는 그 작업공간만', async () => {
  const s = setup(), changes = () => s.db.sql.prepare('select total_changes() as n').get().n;
  await s.put('/thumbs/put', rows(1, 2)); const n = changes(); await s.put('/thumbs/put', rows(1, 2)); assert.equal(changes(), n);
  s.db.sql.prepare('insert into thumbs (ws, key, image, at) values (?, ?, ?, 1)').run(WS2, key(1), pic(5));
  await s.put('/thumbs/drop', {keys: [key(1)]}); assert.deepEqual((await s.put('/thumbs/list', {})).body, {ok: true, keys: [key(2)], more: false});
  assert.equal((await s.put('/wipe', {})).status, 400); assert.equal((await s.put('/wipe', {confirm: 'delete all'})).status, 200);
  assert.deepEqual(s.db.sql.prepare('select ws from thumbs').all().map(r => r.ws), [WS2]); assert.deepEqual((await s.get([key(2)])).body.rows, []);
});
test('저장이 답하지 않거나 한도를 넘으면 503, 오류 글에 파일 번호가 없다. 기록(로그)을 남기는 코드가 없다', async () => {
  const s = setup({env: {DB: {prepare() { throw new Error(`D1 daily limit ${key(1)}`); }, batch() { throw new Error(key(1)); }}}});
  const got = await s.get([key(1)]); assert.equal(got.status, 503); assert.equal(got.text, '{"ok":false,"error":"UNAVAILABLE"}');
  for (const f of ['worker', 'index']) assert.ok(!/console\./.test(read(`cloudflare/store/${f}.mjs`)));
  const toml = read('cloudflare/store/wrangler.toml'); assert.match(toml, /workers_dev = false/); assert.match(toml, /preview_urls = false/); assert.ok(!/enabled = true/.test(toml)); assert.ok(!/SECRET\s*=|OWNER_ID\s*=/.test(toml));
  assert.match(read('cloudflare/store/worker.mjs'), /from '\.\.\/tg-search\/auth\.mjs'/, '열쇠 확인은 한 부품만 쓴다');
});
test('주소·장수가 화면·서버·보안 정책에서 같다', () => {
  assert.equal(APP.STORE_ORIGIN, STORE_ORIGIN); assert.equal(H.STORE_URL, STORE_ORIGIN); assert.ok(read('cloudflare/store/wrangler.toml').includes(new URL(STORE_ORIGIN).hostname));
  assert.ok(APP.READ <= LIMITS.get && APP.SYNC <= H.SYNC_MAX && H.PUT <= LIMITS.put && H.DROP <= LIMITS.drop && H.SAMPLE <= LIMITS.put);
});

// ---------- Edge store-copy ----------
const LOGIN = `${b64({alg: 'ES256'})}.${b64({sub: OWNER, role: 'authenticated'})}.sig`, DELEGATED = `${b64({alg: 'ES256'})}.${b64({sub: OWNER, client_id: 'some-ai'})}.sig`;
function edge({full = true, ws = WS, secret = SECRET, table = new Map(), store = setup()} = {}) {
  const asked = [], logs = [];
  const fetcher = async (url, init = {}) => {
    const u = new URL(url), h = new Headers(init.headers); asked.push({url: String(url), headers: h, body: init.body || ''});
    if (u.origin === STORE_ORIGIN) { h.set('Content-Length', String(Buffer.byteLength(init.body))); return store.send(new Request(url, {method: 'POST', headers: h, body: init.body})); }
    if (u.pathname === '/auth/v1/user') return [LOGIN, DELEGATED].some(t => h.get('Authorization') === `Bearer ${t}`) ? Response.json({id: OWNER}) : new Response('', {status: 401});
    assert.equal(u.pathname, '/rest/v1/app_photo_thumbs'); assert.equal(h.get('Authorization'), `Bearer ${LOGIN}`, '부른 사람의 로그인으로만 읽는다'); assert.equal(u.searchParams.get('workspace_id'), `eq.${WS}`);
    const pick = u.searchParams.get('file_id')?.slice(4, -1).split(',');
    const all = [...table].sort().filter(([k]) => !pick || pick.includes(k)), at = Number(u.searchParams.get('offset') || 0);
    return Response.json((pick ? all : all.slice(at, at + 1000)).map(([file_id, image]) => u.searchParams.get('select').includes('image') ? {file_id, image} : {file_id}));
  };
  const handler = H.createStoreCopyHandler({env: n => ({SUPABASE_URL: SB, SUPABASE_ANON_KEY: 'anon', STORE_INGEST_SECRET: secret})[n], ownerWorkspace: async () => ws, fullApp: async () => full, fetch: fetcher, log: c => logs.push(c)});
  const call = async (body, auth = LOGIN) => { const res = await handler(new Request(`${SB}/functions/v1/store-copy`, {method: 'POST', headers: auth ? {Authorization: `Bearer ${auth}`} : {}, body: JSON.stringify(body)})); return {status: res.status, body: await res.json()}; };
  return {asked, logs, table, store, call, toStore: () => asked.filter(a => a.url.startsWith(STORE_ORIGIN)).length};
}
test('Edge: 로그인 없음·AI 연결 열쇠 401, 작업공간 없음·전체 기능 아님 403. 바깥 저장에는 닿지 않는다', async () => {
  for (const [opt, auth, status] of [[{}, '', 401], [{}, 'wrong', 401], [{}, DELEGATED, 401], [{ws: null}, LOGIN, 403], [{full: false}, LOGIN, 403]]) { const e = edge(opt); assert.equal((await e.call({action: 'sync', keys: [key(1)]}, auth)).status, status); assert.equal(e.toStore(), 0); }
  const off = edge({secret: ''}); assert.deepEqual((await off.call({action: 'fill'})).body, {off: true}); assert.equal(off.toStore(), 0);
  for (const body of [{action: 'sync'}, {action: 'sync', keys: ['a,b']}, {action: 'sync', keys: Array.from({length: 21}, (_, i) => key(i))}]) assert.equal((await edge().call(body)).status, 400);
  assert.equal((await edge().call({action: 'wipe'})).status, 400);
});
test('Edge 함께 쓰기: Supabase에 있으면 보내고 없으면 지운다. 되풀이해도 같고, 화면이 보낸 그림은 쓰지 않는다', async () => {
  const e = edge({table: new Map([[key(1), pic(1)], [key(2), pic(2)]])});
  assert.deepEqual((await e.call({action: 'sync', keys: [key(1), key(2)], image: pic(9)})).body, {saved: 2, dropped: 0});
  e.table.delete(key(1)); assert.deepEqual((await e.call({action: 'sync', keys: [key(1), key(2)]})).body, {saved: 1, dropped: 1});
  assert.deepEqual((await e.store.get([key(1), key(2)])).body.rows, [{key: key(2), image: pic(2)}]);
});
test('Edge 채우기·대조: 되풀이하면 두 곳이 같아지고, 없는 것·남는 것·내용이 다른 것을 숫자로만 알린다', async () => {
  const e = edge({table: new Map(Array.from({length: 45}, (_, i) => [key(i), pic(i)]))});
  await e.store.put('/thumbs/put', {rows: [{key: key(99), image: pic(9)}]});
  assert.deepEqual((await e.call({action: 'check'})).body, {supabase: 45, store: 1, missing: 45, extra: 1, sampled: 0, differ: 0});
  const left = []; for (let i = 0; i < 9 && left.at(-1) !== 0; i++) left.push((await e.call({action: 'fill'})).body.left);
  assert.deepEqual(left, [25, 5, 0]);
  assert.deepEqual((await e.call({action: 'check'})).body, {supabase: 45, store: 45, missing: 0, extra: 0, sampled: 5, differ: 0});
  e.store.db.sql.exec(`update thumbs set image = '${pic(77)}'`);
  const bad = (await e.call({action: 'check'})).body; assert.equal(bad.differ, 5); assert.ok(!JSON.stringify(bad).includes('pictureFile'));
});
test('Edge: 바깥 저장이 거절·멈춤이면 502와 코드만. 로그에 파일 번호가 없다', async () => {
  const e = edge({table: new Map([[key(1), pic(1)]]), store: setup({env: {INGEST_SECRET: 'another-secret-another-secret-1234567'}})});
  assert.deepEqual(await e.call({action: 'sync', keys: [key(1)]}), {status: 502, body: {error: 'STORE_REFUSED'}}); assert.deepEqual(e.logs, ['STORE_REFUSED']);
});
test('두 곳의 내용 지문 계산이 같다', async () => {
  const src = read('supabase/functions/store-copy/handler.ts'); assert.match(src, /d\.subarray\(0, 8\)/); assert.match(await sumOf('x'), /^[0-9a-f]{16}$/);
});
