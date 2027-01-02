// 큰 자료 저장 Worker를 실제 workerd·D1(miniflare)에서 돌려 보고 걸린 시간·쓴 줄·읽은 줄·크기를 잰다(설계 docs/design/big-data-off-supabase.md 9절).
// 바깥으로 나가지 않는다: 로그인 공개키·번호·그림은 여기서 만든 가짜다.
//   (저장소 밖 빈 폴더에서) npm i miniflare@4 esbuild
//   node scripts/ops/store-local.mjs <그 폴더>/node_modules [장수, 기본 365]
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, resolve} from 'node:path';
import {webcrypto as crypto, randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const root = fileURLToPath(new URL('../../', import.meta.url)), mods = resolve(process.argv[2] || 'node_modules'), N = Number(process.argv[3] || 365);
const need = createRequire(join(mods, 'x.js')), {Miniflare, Response: R} = need('miniflare'), esbuild = need('esbuild');
const ISSUER = 'https://auth.example.test/auth/v1', OWNER = '10000000-0000-4000-8000-000000000001', WS = '20000000-0000-4000-8000-000000000001', SECRET = 'local-only-secret-'.padEnd(48, 'x');
const {publicKey, privateKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const jwk = {...await crypto.subtle.exportKey('jwk', publicKey), kid: 'k1', alg: 'ES256', use: 'sig'}, b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url'), t = Math.floor(Date.now() / 1000);
const head = `${b64({alg: 'ES256', kid: 'k1'})}.${b64({iss: ISSUER, sub: OWNER, aud: 'authenticated', role: 'authenticated', exp: t + 3600, iat: t})}`;
const token = `${head}.${Buffer.from(await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, privateKey, Buffer.from(head))).toString('base64url')}`;
const built = await esbuild.build({entryPoints: [join(root, 'cloudflare/store/index.mjs')], bundle: true, format: 'esm', write: false, target: 'es2022'});
const mf = new Miniflare({modules: true, script: built.outputFiles[0].text, compatibilityDate: '2026-08-01', d1Databases: ['DB'], bindings: {AUTH_ISSUER: ISSUER, OWNER_ID: OWNER, INGEST_SECRET: SECRET},
  outboundService: async req => req.url === `${ISSUER}/.well-known/jwks.json` ? R.json({keys: [jwk]}) : new R('no', {status: 500})});
const db = await mf.getD1Database('DB');
for (const s of readFileSync(join(root, 'cloudflare/store/schema.sql'), 'utf8').replace(/^\s*--.*$/gm, '').split(';')) if (s.trim()) await db.prepare(s).run();
const post = async (path, body, read) => { const at = performance.now(), res = await mf.dispatchFetch(`https://store.example.test${path}`, {method: 'POST', headers: {'content-type': 'application/json', ...(read ? {authorization: `Bearer ${token}`, origin: 'https://bokdoong.com'} : {'x-store-secret': SECRET})}, body: JSON.stringify(read ? body : {user: OWNER, ws: WS, ...body})}); return {status: res.status, body: await res.json(), ms: performance.now() - at}; };
// 운영의 평균(한 장 약 53KB)에 맞춘 크기.
const pics = Array.from({length: N}, (_, i) => ({key: `pictureFile${String(i).padStart(5, '0')}--abcdef`, image: Buffer.concat([Buffer.from('RIFF'), randomBytes(39000 + i % 1000)]).toString('base64')}));
let ms = 0; for (let i = 0; i < N; i += 10) { const r = await post('/thumbs/put', {rows: pics.slice(i, i + 10)}); assert.equal(r.status, 200); ms += r.ms; }
const size = (await db.prepare('select 1').run()).meta.size_after;
console.log(`넣기 ${N}장: 묶음(10장)당 ${(ms / Math.ceil(N / 10)).toFixed(0)}ms · DB ${(size / 1e6).toFixed(1)}MB`);
const wrote = await db.prepare('insert into thumbs (ws, key, image, at) values (?1, ?2, ?3, 1)').bind(WS, 'countingRowsXX', pics[0].image).run(); console.log(`새 한 장에 쓴 줄 ${wrote.meta.rows_written}`);
const times = []; let bytes = 0;
for (let i = 0; i < N; i += 12) { const want = pics.slice(i, i + 12), r = await post('/thumbs/get', {keys: want.map(p => p.key)}, true); assert.equal(r.status, 200); const got = new Map(r.body.rows.map(x => [x.key, x.image])); for (const p of want) assert.equal(got.get(p.key), p.image); times.push(r.ms); bytes += JSON.stringify(r.body).length; }
times.sort((a, b) => a - b); console.log(`읽기 ${N}장: 12장씩 ${times.length}번 · 가운데 ${times[times.length >> 1].toFixed(0)}ms · 가장 느린 ${times.at(-1).toFixed(0)}ms · ${(bytes / 1e6).toFixed(1)}MB, 모두 넣은 것과 같음`);
const q = await db.prepare(`select key, image from thumbs where ws = (select ws from owners where user_id = ?1) and key in (${pics.slice(0, 12).map((_, i) => '?' + (i + 2)).join(',')})`).bind(OWNER, ...pics.slice(0, 12).map(p => p.key)).all(); console.log(`읽기 한 번(12장)에 읽은 줄 ${q.meta.rows_read}`);
assert.equal((await post('/thumbs/get', {keys: [pics[0].key]}, false)).status, 403); assert.equal((await post('/wipe', {confirm: 'delete all'})).status, 200); assert.deepEqual((await post('/thumbs/get', {keys: [pics[0].key]}, true)).body.rows, []);
console.log('열쇠 없는 읽기 거절 · 모두 지우기 확인'); await mf.dispose();
