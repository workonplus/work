import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {openD1} from '../helpers/d1-sqlite.mjs';
import {ROOMS, ROWS, CASES, NONE} from '../fixtures/tg-search-corpus.mjs';
import {createWorker, APP_ORIGIN} from '../../cloudflare/tg-search/worker.mjs';
import {createStore, blockedRooms, bareRoom, LIMITS} from '../../cloudflare/tg-search/store.mjs';
import {parseFind, typoQueries, excerptOf, typoAt} from '../../cloudflare/tg-search/match.mjs';

// 요청 #5557(설계 docs/design/tg-search-d1.md): 텔레그램 찾기 Worker. 네트워크 없음 — 로그인 공개키·열쇠·방·글은 모두 지어낸 것이다. DB는 node:sqlite로 흉내 낸 D1.
const {subtle} = webcrypto;
const ISSUER = 'https://auth.example.test/auth/v1', OWNER = '10000000-0000-4000-8000-000000000001', OTHER = '10000000-0000-4000-8000-000000000002', BOT = 'bot-client-id';
const SECRET = 'synthetic-ingest-secret-0123456789abcdef', FAMILY = '-1009998887776', NOW = Date.parse('2027-01-01T03:00:00Z'), T = NOW / 1000;
const b64 = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const pair = await subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']), stranger = await subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const JWK = {...await subtle.exportKey('jwk', pair.publicKey), kid: 'k1', alg: 'ES256', use: 'sig'};
const CLAIMS = {iss: ISSUER, sub: OWNER, aud: 'authenticated', role: 'authenticated', exp: T + 3600, iat: T - 10};
async function token(claims = {}, {head = {}, key = pair.privateKey} = {}) {
  const text = `${b64({alg: 'ES256', kid: 'k1', typ: 'JWT', ...head})}.${b64({...CLAIMS, ...claims})}`;
  return `${text}.${Buffer.from(await subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, key, Buffer.from(text))).toString('base64url')}`;
}
function setup({env = {}, keys = [JWK], db = openD1()} = {}) {
  const net = [], box = {now: NOW, keys};
  const worker = createWorker({now: () => box.now, fetchImpl: async url => { net.push(String(url)); return box.keys ? Response.json({keys: box.keys}) : new Response('', {status: 500}); }});
  const all = {DB: db, AUTH_ISSUER: ISSUER, OWNER_ID: OWNER, BOT_CLIENT_ID: BOT, BLOCKED_ROOMS: FAMILY, INGEST_SECRET: SECRET, ...env};
  const call = async (path, body, headers = {}, method = 'POST') => {
    const res = await worker.fetch(new Request(`https://find.example.test${path}`, {method, headers: {'Content-Type': 'application/json', ...headers}, ...(method === 'POST' ? {body: typeof body === 'string' ? body : JSON.stringify(body)} : {})}), all);
    const text = await res.text();
    return {status: res.status, headers: res.headers, text, body: text ? JSON.parse(text) : null};
  };
  const put = (body, headers = {'x-tg-search-secret': SECRET}) => call('/put', body, headers);
  const read = async (path, body, claims, opt) => call(path, body, {Authorization: `Bearer ${await token(claims, opt)}`, Origin: APP_ORIGIN});
  return {call, put, read, net, box, db, all};
}
const ROOM = '-1001234567890';
const message = (id, text, extra = {}) => ({id, at: new Date((T - 86400 + id) * 1000).toISOString(), who: '가상 사람', text, ...extra});
const count = (db, table) => db.sql.prepare(`select count(*) as n from ${table}`).get().n;

// ---------- 찾기 품질 ----------
const table = await (async () => {
  const db = openD1(), store = createStore(db, {blocked: blockedRooms(FAMILY), now: () => NOW});
  for (let r = 0; r < ROOMS.length; r++) await store.add({room: `-10012345678${r}`, label: ROOMS[r], messages: ROWS.flatMap(([at, text, file], i) => at === r ? [{id: i + 1, at: T - 90 * 86400 + i * 600, who: '가상 사람', text, fname: file || '', fkind: file ? 'doc' : '', fid: file ? `file_id_${String(i).padStart(6, '0')}` : '', md5: ''}] : [])});
  return store;
})();
test(`찾기 품질 시험표: 지어낸 글 ${ROWS.length}줄에서 물음 ${CASES.length}개(두 글자·일부·띄어쓰기·비슷한 말·오타·첨부 이름)`, async () => {
  assert.ok(ROWS.length >= 100 && CASES.length >= 75);
  const bad = [];
  for (const [query, want, o = {}] of CASES) {
    const {items} = await table.find({query, also: o.also, limit: 60}), ids = items.map(x => x.message), mine = items.filter(x => want.includes(x.message));
    const miss = want.filter(id => !ids.includes(id)), extra = (o.not || []).filter(id => ids.includes(id));
    if (miss.length || extra.length || o.top && ids[0] !== o.top || o.how && mine.some(x => x.how !== o.how)) bad.push({query, miss, extra, got: items.map(x => `${x.message}:${x.how}`)});
  }
  assert.deepEqual(bad, []);
  for (const query of NONE) assert.deepEqual((await table.find({query, limit: 60})).items, [], query);
});
test('차례: 정확한 것 → 비슷한 말 → 오타, 같은 차례는 최근 것부터. 칠할 구간은 맞은 글자다', async () => {
  const {items} = await table.find({query: '회의', limit: 60}), order = {exact: 0, also: 1, typo: 2};
  for (let i = 1; i < items.length; i++) { assert.ok(order[items[i - 1].how] <= order[items[i].how]); if (items[i].how === items[i - 1].how) assert.ok(items[i - 1].at >= items[i].at); }
  const cut = x => x.marks.map(([a, b]) => x.text.slice(a, b));
  assert.deepEqual(cut(items[0]), ['회의']);
  assert.deepEqual(cut((await table.find({query: '면담 국토부', limit: 1})).items[0]), ['국토부', '면담']);
  assert.deepEqual(cut((await table.find({query: '국토부', limit: 60})).items.find(x => x.message === 9)), ['국토 부']);
  assert.deepEqual(cut((await table.find({query: '간당회', limit: 1})).items[0]), ['간담회']);
  const long = excerptOf(`${'앞글 '.repeat(100)}간담회 ${'뒷글 '.repeat(100)}`, [[200, 3]]);
  assert.ok([...long.text].length <= 112); assert.deepEqual(long.marks.map(([a, b]) => long.text.slice(a, b)), ['간담회']);
});
test('찾는 말 모양: 한 글자·빈 말·너무 긴 말은 거절, 물음의 문법으로 쓰이는 글자는 그냥 글자다', async () => {
  for (const q of ['', ' ', '가', '!!', '가'.repeat(101), '하나 둘 셋 넷 다섯 여섯 일곱']) assert.equal(parseFind(q).error, 'BAD_QUERY', q);
  for (const q of ['간담회" OR "면담', "간담회') --", 'g:간담회 NOT 면담', '간담* NEAR(회)', '"', 'AND OR NOT']) { const r = await table.find({query: q, limit: 5}); assert.ok(r.error === 'BAD_QUERY' || Array.isArray(r.items), q); }
  assert.equal(typoAt('국회의원실', '회의'), null);
  for (const w of ['간담회', '무임수송비용지원촉구', 'ktx']) for (const q of typoQueries(parseFind(w))) assert.ok(Buffer.byteLength(q) < 20000);
});

// ---------- 읽기 열쇠 ----------
test('읽기: 주인의 로그인 열쇠만 통과한다 — 서명·발급자·만료·역할·사람·위임 열쇠', async () => {
  const s = setup();
  await s.put({room: ROOM, label: '가상지부 간부방', messages: [message(1, '간담회 자료')]});
  const ok = await s.read('/find', {query: '간담회'});
  assert.equal(ok.status, 200); assert.equal(ok.body.items[0].message, 1);
  assert.deepEqual([ok.body.items[0].room, ok.body.items[0].room_key], ['가상지부 간부방', ROOM]);
  const refused = [
    [{sub: OTHER}], [{sub: undefined}], [{iss: 'https://evil.example/auth/v1'}], [{iss: undefined}], [{exp: T - 60}], [{exp: undefined}], [{exp: String(T + 99)}], [{nbf: T + 600}], [{iat: T + 600}],
    [{role: 'anon'}], [{role: 'service_role'}], [{aud: 'other'}], [{is_anonymous: true}], [{client_id: 'other-ai'}], [{client_id: 7}], [{client_id: {a: 1}}],
    [{}, {key: stranger.privateKey}], [{}, {head: {alg: 'none'}}], [{}, {head: {alg: 'HS256'}}], [{}, {head: {alg: 'RS256'}}], [{}, {head: {kid: 'k2'}}], [{}, {head: {kid: undefined}}], [{}, {head: {crit: ['x']}}],
  ];
  for (const [claims, opt] of refused) for (const path of ['/find', '/around']) {
    const r = await s.read(path, path === '/find' ? {query: '간담회'} : {id: ok.body.items[0].id}, claims, opt);
    assert.equal(r.status, 401, JSON.stringify([claims, opt?.head])); assert.deepEqual(r.body, {ok: false, error: 'UNAUTHORIZED'});
  }
  for (const Authorization of ['', 'Bearer ', 'Bearer a.b', 'Bearer a.b.c', `Bearer ${b64({alg: 'none'})}.${b64(CLAIMS)}.`, `Basic ${await token()}`]) assert.equal((await s.call('/find', {query: '간담회'}, {Authorization})).status, 401);
  const [h, p, sig] = (await token()).split('.');
  assert.equal((await s.call('/find', {query: '간담회'}, {Authorization: `Bearer ${h}.${b64({...CLAIMS, sub: OWNER, extra: 1})}.${sig}`})).status, 401, '내용을 바꾸면 서명이 어긋난다'); assert.ok(p);
  assert.equal((await s.call('/find', {query: '간담회'}, {'x-tg-search-secret': SECRET})).status, 401, '넣기 비밀값으로는 읽지 못한다');
});
test('읽기: 개인 봇의 위임 열쇠는 그 연결 번호일 때만, 연결 번호를 안 정했으면 모두 거절', async () => {
  const s = setup();
  assert.equal((await s.read('/find', {query: '간담회'}, {client_id: BOT})).status, 200);
  assert.equal((await s.read('/find', {query: '간담회'}, {client_id: BOT, sub: OTHER})).status, 401);
  assert.equal((await setup({env: {BOT_CLIENT_ID: undefined}}).read('/find', {query: '간담회'}, {client_id: BOT})).status, 401);
});
test('공개키: 한 번 받아 기억하고, 모르는 번호가 쏟아져도 1분에 한 번만 다시 받으며, 못 받으면 닫힌다', async () => {
  const s = setup();
  for (let i = 0; i < 3; i++) await s.read('/find', {query: '간담회'});
  assert.deepEqual(s.net, [`${ISSUER}/.well-known/jwks.json`]);
  s.box.now += 20000;
  for (let i = 0; i < 5; i++) assert.equal((await s.read('/find', {query: '간담회'}, {}, {head: {kid: `x${i}`}})).status, 401);
  assert.equal(s.net.length, 1);
  s.box.now += 61000; await s.read('/find', {query: '간담회'}, {}, {head: {kid: 'y'}}); assert.equal(s.net.length, 2);
  assert.equal((await setup({keys: null}).read('/find', {query: '간담회'})).status, 401);
  assert.equal((await setup({keys: []}).read('/find', {query: '간담회'})).status, 401, '공개키가 없는 프로젝트(대칭키)면 열리지 않는다');
  assert.equal((await setup({keys: [{...JWK, use: 'enc'}]}).read('/find', {query: '간담회'})).status, 401);
});
test('출처: 앱 주소 하나와 정확히 같을 때만 허용 머리글을 붙인다', async () => {
  const s = setup(), auth = {Authorization: `Bearer ${await token()}`};
  for (const Origin of ['https://bokdoong.com.evil.example', 'https://evil-bokdoong.com', 'http://bokdoong.com', 'https://www.bokdoong.com', 'https://share.bokdoong.com', 'https://blog.bokdoong.com', 'null', 'https://bokdoong.com:8443']) {
    for (const method of ['POST', 'OPTIONS']) { const r = await s.call('/find', {query: '간담회'}, {...auth, Origin}, method); assert.equal(r.status, 403, Origin); assert.equal(r.headers.get('Access-Control-Allow-Origin'), null); }
  }
  const pre = await s.call('/find', null, {Origin: APP_ORIGIN}, 'OPTIONS');
  assert.equal(pre.status, 204); assert.equal(pre.headers.get('Access-Control-Allow-Origin'), 'https://bokdoong.com'); assert.equal(pre.headers.get('Access-Control-Allow-Credentials'), null);
  assert.equal((await s.call('/put', null, {Origin: APP_ORIGIN}, 'OPTIONS')).headers.get('Access-Control-Allow-Origin'), null, '넣기 입구는 브라우저에 열지 않는다');
  const r = await s.read('/find', {query: '간담회'});
  assert.equal(r.headers.get('Cache-Control'), 'no-store'); assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff'); assert.match(r.headers.get('Vary'), /Origin/);
});

// ---------- 넣기 ----------
test('넣기: 비밀값만 통과하고, 로그인 열쇠·브라우저에서는 닫혀 있으며, 짧은 비밀값은 없는 것으로 본다', async () => {
  const s = setup(), body = {room: ROOM, label: '방', messages: [message(1, '글')]};
  for (const headers of [{}, {'x-tg-search-secret': ''}, {'x-tg-search-secret': `${SECRET}x`}, {'x-tg-search-secret': SECRET.slice(1)}, {'x-tg-search-secret': SECRET, Origin: APP_ORIGIN}, {'x-tg-search-secret': SECRET, Authorization: `Bearer ${await token()}`}, {Authorization: `Bearer ${await token()}`}])
    for (const path of ['/put', '/docs', '/doc', '/state']) assert.equal((await s.call(path, body, headers)).status, 401);
  assert.equal((await setup({env: {INGEST_SECRET: 'short'}}).put(body, {'x-tg-search-secret': 'short'})).status, 401);
  assert.equal((await setup({env: {INGEST_SECRET: undefined}}).put(body, {'x-tg-search-secret': 'undefined'})).status, 401);
  assert.equal(count(s.db, 'msgs'), 0);
});
test('가족 방: 받는 쪽이 방 번호로 막고(앞붙이가 달라도), 막을 방을 안 정했으면 아무것도 받지도 내보내지도 않는다', async () => {
  const s = setup();
  for (const room of [FAMILY, '-9998887776', '9998887776']) { const r = await s.put({room, label: '가족', messages: [message(1, '가족 이야기')]}); assert.equal(r.status, 403, room); assert.equal(r.body.error, 'ROOM_BLOCKED'); }
  assert.equal(count(s.db, 'rooms') + count(s.db, 'msgs'), 0);
  for (const BLOCKED_ROOMS of [undefined, '', '  ', '가족방', `${FAMILY},이름`]) {
    const n = setup({env: {BLOCKED_ROOMS}});
    assert.equal((await n.put({room: ROOM, label: '방', messages: [message(1, '글')]})).status, 503, String(BLOCKED_ROOMS));
    assert.equal((await n.read('/find', {query: '간담회'})).status, 503);
  }
  assert.equal(bareRoom('-1009998887776'), '9998887776'); assert.equal(bareRoom('-100'), '100');
});
test('가족 방: 뒤늦게 막은 방의 글은 바로 안 보이고, 다음 넣기 때 글·조각·문서까지 지워진다', async () => {
  const db = openD1(), before = setup({db, env: {BLOCKED_ROOMS: '777'}}), late = '-1005554443332';
  await before.put({room: late, label: '늦게 막은 방', messages: [message(1, '비밀 간담회', {file: '비밀.hwp', kind: 'doc', file_id: 'file_id_000001', md5: 'a'.repeat(32)}), message(2, '비밀 회의')]});
  await before.call('/doc', {key: 'a'.repeat(32), text: '문서 속 비밀 간담회'}, {'x-tg-search-secret': SECRET});
  const seen = (await before.read('/find', {query: '비밀'})).body.items; assert.equal(seen.length, 2);
  const after = setup({db, env: {BLOCKED_ROOMS: `777 ${late}`}});
  assert.deepEqual((await after.read('/find', {query: '비밀'})).body.items, []);
  assert.equal((await after.read('/around', {id: seen[0].id})).status, 404);
  await after.put({room: ROOM, label: '방', messages: [message(9, '다른 글')]});
  assert.equal(count(db, 'msgs'), 1); assert.equal(count(db, 'docs') + count(db, 'parts'), 0);
  assert.equal(db.sql.prepare("select count(*) as n from msgs_fts where msgs_fts match '\"비밀\"'").get().n, 0);
  await after.put({room: ROOM, label: '방', messages: [message(10, '또 다른 글')]}); assert.equal(count(db, 'rooms'), 1);
});
test('넣기 모양: 모르는 칸·틀린 값이 하나라도 있으면 묶음 전체를 받지 않고, 보이지 않는 글자는 지운다', async () => {
  const s = setup(), good = {room: ROOM, label: '방', messages: [message(1, '글')]};
  for (const change of [{extra: 1}, {room: 'abc'}, {room: 5}, {label: 7}, {back: 'yes'}, {messages: []}, {messages: 'x'}, {messages: Array.from({length: LIMITS.messages + 1}, (_, i) => message(i + 1, '글'))},
    ...[{id: 0}, {id: 1.5}, {id: '1'}, {at: 'x'}, {at: '2050-01-01T00:00:00Z'}, {at: '1999-01-01T00:00:00Z'}, {text: 5}, {kind: 'exe'}, {file_id: '../x'}, {md5: 'zz'}, {url: 'https://evil.example'}].map(x => ({messages: [message(2, '앞글'), message(1, '글', x)]})), {messages: [message(1, '글'), message(1, '글')]}])
    assert.equal((await s.put({...good, ...change})).status, 400, JSON.stringify(change).slice(0, 80));
  assert.equal(count(s.db, 'msgs'), 0);
  assert.equal((await s.call('/put', '{', {'x-tg-search-secret': SECRET})).status, 400); assert.equal((await s.call('/put', '[]', {'x-tg-search-secret': SECRET})).status, 400);
  assert.equal((await s.call('/put', 'x'.repeat(300 * 1024), {'x-tg-search-secret': SECRET})).status, 413);
  await s.put({room: ROOM, label: '방\u202e이름', messages: [message(3, '간\u200b담회\u0000 자료')]});
  assert.equal(s.db.sql.prepare('select body from msgs').get().body, '간 담회  자료'); assert.equal(s.db.sql.prepare('select label from rooms').get().label, '방 이름');
});
test('같은 메시지는 한 번만: 다시 보내도, 새 글과 섞어 보내도, 날이 달라도', async () => {
  const s = setup();
  assert.deepEqual((await s.put({room: ROOM, label: '방', messages: [message(1, '첫 글'), message(2, '둘째 글')]})).body.added, 2);
  const again = await s.put({room: ROOM, label: '방 새 이름', messages: [message(1, '바뀐 글'), message(2, '둘째 글'), message(3, '셋째 글')]});
  assert.deepEqual([again.body.added, again.body.existing], [1, 2]);
  await s.put({room: '12345', label: '1대1', messages: [message(1, '다른 방 첫 글')]});
  await s.put({room: ROOM, label: '방 새 이름', back: true, messages: [{...message(4, '아주 옛 글'), at: '2020-05-01T00:00:00Z'}]});
  assert.equal(count(s.db, 'msgs'), 5); assert.equal(s.db.sql.prepare('select body from msgs where mid = 1 order by id').get().body, '첫 글');
  assert.equal(s.db.sql.prepare('select body from msgs order by id limit 1').get().body, '아주 옛 글', '나중에 넣은 옛 글도 번호는 옛 자리');
  assert.equal((await s.read('/find', {query: '첫 글'})).body.items.find(x => x.room_key === ROOM).room, '방 새 이름');
});
test('무료 한도 지키기: 하루 쓰기 몫(지난 것이 먼저 멈춤)·하루 찾기 수·자리', async () => {
  const s = setup(), day = '2027-01-01', set = (w, f = 0) => s.db.sql.prepare('insert or replace into days values (?,?,?)').run(day, w, f);
  set(LIMITS.backWritten);
  assert.equal((await s.put({room: ROOM, label: '방', back: true, messages: [message(1, '옛 글')]})).status, 429);
  assert.equal((await s.put({room: ROOM, label: '방', messages: [message(2, '새 글')]})).status, 200, '매시 새 글은 아직 들어간다');
  set(LIMITS.dayWritten); assert.equal((await s.put({room: ROOM, label: '방', messages: [message(3, '새 글')]})).status, 429);
  set(0, LIMITS.daySearches); const r = await s.read('/find', {query: '새 글'}); assert.deepEqual([r.status, r.body.error], [429, 'DAY_FULL']);
  s.box.now += 86400000; // 다음 날은 다시 열린다(로그인 열쇠도 새것)
  assert.equal((await s.read('/find', {query: '새 글'}, {exp: T + 90000, iat: T + 86000})).status, 200);
  const f = setup(); await f.put({room: ROOM, label: '방', messages: Array.from({length: 20}, (_, i) => message(i + 1, `글 번호 ${i + 1}`))});
  f.db.size = LIMITS.trimAt;
  assert.equal((await f.put({room: ROOM, label: '방', back: true, messages: [message(30, '옛 글')]})).status, 409, '자리가 차면 지난 것은 더 받지 않는다');
  const cut = await f.put({room: ROOM, label: '방', messages: [message(40, '새 글')]});
  assert.equal(cut.body.full, true); assert.equal(f.db.sql.prepare('select min(mid) as m from msgs').get().m, 8, '오래된 것부터 넣은 만큼 조금 더 지운다'); assert.equal((await f.read('/find', {query: '새 글'})).body.items[0].message, 40);
});

// ---------- 문서 글자 ----------
test('문서 속 글자: 아직 안 읽은 것만 번호·종류로 주고, 넣으면 찾히며, 세 번 못 읽으면 그만둔다', async () => {
  const s = setup(), key = 'b'.repeat(32), h = {'x-tg-search-secret': SECRET}, doc = (id, md5, name) => message(id, '', {file: name, kind: 'doc', file_id: `file_id_00000${id}`, md5});
  await s.put({room: ROOM, label: '방', messages: [doc(1, key, '가상 계획.hwp'), doc(2, key, '가상 계획.hwp'), doc(3, 'c'.repeat(32), '못 읽는 것.pdf'), message(4, '', {file: '영상.mp4', kind: 'video', file_id: 'file_id_000009'}), message(5, '', {kind: 'photo'})]});
  assert.deepEqual((await s.call('/docs', {limit: 10}, h)).body.items, [{key: 'c'.repeat(32), file: 'file_id_000003', ext: 'pdf'}, {key, file: 'file_id_000001', ext: 'hwp'}], '같은 파일은 한 번, 파일 이름은 주지 않는다');
  const text = `${'머리말 '.repeat(400)}역무 자동화 대응 계획 ${'꼬리말 '.repeat(400)}`;
  assert.ok((await s.call('/doc', {key, text}, h)).body.parts > 2);
  const got = (await s.read('/find', {query: '역무자동화'})).body.items;
  assert.deepEqual(got.map(x => [x.message, x.hit, x.file, x.how]), [[1, 'doc', '가상 계획.hwp', 'exact']]); assert.match(got[0].text, /역무 자동화/);
  assert.equal((await s.call('/doc', {key, text: '다른 글'}, h)).body.existing, true);
  for (let i = 0; i < 3; i++) await s.call('/doc', {key: 'c'.repeat(32), text: ''}, h);
  assert.deepEqual((await s.call('/docs', {limit: 10}, h)).body.items, []); assert.equal((await s.call('/doc', {key: 'd'.repeat(32), text: 'x'}, h)).status, 404);
  assert.deepEqual((await s.read('/find', {query: '사진'})).body.items, [], '이름 없는 사진은 찾기에 나오지 않는다');
  const st = (await s.call('/state', {}, h)).body; assert.equal(st.docs_todo, 0); assert.doesNotMatch(JSON.stringify(st), /방|계획/);
});

// ---------- 앞뒤 대화 ----------
test('앞뒤 대화: 같은 방만, 시간 차례로, 더 보기가 이어진다', async () => {
  const s = setup();
  await s.put({room: '12345', label: '홍길동 1대1', messages: Array.from({length: 45}, (_, i) => message(i + 1, i === 24 ? '여기 간담회' : `대화 ${i + 1}`))});
  await s.put({room: ROOM, label: '다른 방', messages: [message(26, '섞이면 안 되는 글')]});
  const hit = (await s.read('/find', {query: '간담회'})).body.items[0], mid = (await s.read('/around', {id: hit.id})).body;
  assert.deepEqual(mid.items.map(x => x.message), Array.from({length: 21}, (_, i) => i + 15)); assert.deepEqual([mid.room, mid.older, mid.newer], ['홍길동 1대1', true, true]);
  const old = (await s.read('/around', {id: mid.items[0].id, dir: 'older'})).body; assert.deepEqual([old.items[0].message, old.items.at(-1).message, old.older], [1, 14, false]);
  const next = (await s.read('/around', {id: mid.items.at(-1).id, dir: 'newer'})).body; assert.deepEqual([next.items[0].message, next.items.at(-1).message, next.newer], [36, 45, false]);
  for (const body of [{id: 5}, {id: '0'}, {id: '1 or 1=1'}, {id: hit.id, dir: 'all'}, {id: hit.id, room: 1}]) assert.equal((await s.read('/around', body)).status, 400);
  assert.equal((await s.read('/around', {id: '1'})).status, 404);
});

// ---------- 새지 않기 ----------
test('실패 답에는 찾는 말·글·오류 글이 없고, 소스에 로그가 없으며, 비밀값·방 번호가 설정 파일에 없다', async () => {
  const s = setup({db: {prepare() { throw new Error('간담회 near "비밀"'); }, batch() { throw new Error('x'); }}});
  const r = await s.read('/find', {query: '간담회'}); assert.equal(r.status, 503); assert.equal(r.text, '{"ok":false,"error":"UNAVAILABLE"}');
  for (const path of ['/', '/find/', '/FIND', '/purge', '/admin']) assert.equal((await s.call(path, {})).status, 404);
  assert.equal((await s.call('/find', null, {}, 'GET')).status, 405);
  const dir = new URL('../../cloudflare/tg-search/', import.meta.url);
  for (const f of readdirSync(dir)) assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*$/gm, ''), /console\.|waitUntil|sendMessage|api\.telegram/, f);
  const toml = readFileSync(new URL('wrangler.toml', dir), 'utf8');
  assert.match(toml, /workers_dev = false/); assert.match(toml, /preview_urls = false/); assert.match(toml, /\[observability\]\nenabled = false/); assert.match(toml, /invocation_logs = false/);
  assert.doesNotMatch(toml.replace(/^#.*$/gm, ''), /OWNER_ID|INGEST_SECRET|BLOCKED_ROOMS|BOT_CLIENT_ID/);
  assert.deepEqual([...toml.matchAll(/^pattern = "(.+)"$/gm)].map(m => m[1]), ['find.bokdoong.com']);
  assert.doesNotMatch(readFileSync(new URL('../wrangler.toml', dir), 'utf8'), /d1_databases|find\.bokdoong/, '앱·공유 주소를 맡는 Worker는 이 저장을 모른다');
  assert.equal(Object.keys(await import('../../cloudflare/tg-search/index.mjs')).join(), 'default');
});
