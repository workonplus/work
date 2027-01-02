// 텔레그램 찾기 Worker를 실제 workerd·D1(miniflare)에서 돌려 보고 크기·읽은 줄·쓴 줄을 잰다(설계 docs/design/tg-search-d1.md 2절).
// 바깥으로 나가지 않는다: 로그인 공개키도 여기서 만든 가짜다. 글은 저장소 문서에서 잘라 만든 연습 글이다.
//   (저장소 밖 빈 폴더에서) npm i miniflare@4 esbuild
//   node scripts/ops/tg-search-local.mjs <그 폴더>/node_modules [메시지 수, 기본 20000]
import {createRequire} from 'node:module';
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, resolve} from 'node:path';
import {webcrypto as crypto, randomInt} from 'node:crypto';

const root = fileURLToPath(new URL('../../', import.meta.url)), mods = resolve(process.argv[2] || 'node_modules'), N = Number(process.argv[3] || 20000);
const need = createRequire(join(mods, 'x.js')), {Miniflare} = need('miniflare'), esbuild = need('esbuild');
const ISSUER = 'https://auth.example.test/auth/v1', OWNER = '10000000-0000-4000-8000-000000000001', SECRET = 'local-only-secret-'.padEnd(48, 'x');
const {publicKey, privateKey} = await crypto.subtle.generateKey({name: 'ECDSA', namedCurve: 'P-256'}, true, ['sign', 'verify']);
const jwk = {...await crypto.subtle.exportKey('jwk', publicKey), kid: 'k1', alg: 'ES256', use: 'sig'};
const b64 = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url'), t = Math.floor(Date.now() / 1000);
const head = `${b64({alg: 'ES256', kid: 'k1'})}.${b64({iss: ISSUER, sub: OWNER, aud: 'authenticated', role: 'authenticated', exp: t + 86000, iat: t})}`;
const token = `${head}.${Buffer.from(await crypto.subtle.sign({name: 'ECDSA', hash: 'SHA-256'}, privateKey, Buffer.from(head))).toString('base64url')}`;

const built = await esbuild.build({entryPoints: [join(root, 'cloudflare/tg-search/index.mjs')], bundle: true, format: 'esm', write: false, target: 'es2022'});
const mf = new Miniflare({modules: true, script: built.outputFiles[0].text, compatibilityDate: '2026-08-01', d1Databases: ['DB'],
  bindings: {AUTH_ISSUER: ISSUER, OWNER_ID: OWNER, BLOCKED_ROOMS: '999', INGEST_SECRET: SECRET},
  outboundService: async req => { const {Response} = need('miniflare'); return req.url === `${ISSUER}/.well-known/jwks.json` ? Response.json({keys: [jwk]}) : new Response('no', {status: 500}); }});
const db = await mf.getD1Database('DB');
const schema = readFileSync(join(root, 'cloudflare/tg-search/schema.sql'), 'utf8').replace(/^\s*--.*$/gm, '');
for (const s of schema.split(';')) if (s.trim()) await db.prepare(s).run();

const words = readdirSync(join(root, 'docs/design')).filter(f => f.endsWith('.md')).flatMap(f => readFileSync(join(root, 'docs/design', f), 'utf8').replace(/[`|*#>[\]()]/g, ' ').split(/\s+/)).filter(w => /[가-힣]/.test(w) && w.length < 14);
const take = chars => { let out = ''; let i = randomInt(words.length); while (out.length < chars) out += (out ? ' ' : '') + words[i++ % words.length]; return out; };
// 짧은 글이 많고 가끔 긴 공지가 있는 모양: 절반은 8~40자, 열에 하나는 200~800자.
const length = () => { const r = Math.random(); return r < 0.5 ? randomInt(8, 40) : r < 0.9 ? randomInt(40, 120) : randomInt(200, 800); };
const post = async (path, body, read) => { const at = performance.now(), res = await mf.dispatchFetch(`https://find.example.test${path}`, {method: 'POST', headers: {'content-type': 'application/json', ...(read ? {authorization: `Bearer ${token}`, origin: 'https://bokdoong.com'} : {'x-tg-search-secret': SECRET})}, body: JSON.stringify(body)}); return {status: res.status, body: await res.json(), ms: performance.now() - at}; };

let chars = 0, putMs = 0, puts = 0;
const start = t - N * 40;
for (let i = 0; i < N; i += 150) {
  const messages = Array.from({length: Math.min(150, N - i)}, (_, k) => { const text = take(length()); chars += text.length; const doc = Math.random() < 0.03; return {id: i + k + 1, at: new Date((start + (i + k) * 40) * 1000).toISOString(), who: '가상 사람', text, ...(doc ? {file: take(12) + '.hwp', kind: 'doc', file_id: `file_id_${i + k}_000000`} : {})}; });
  const r = await post('/put', {room: `-100${1000000000 + (i / 150) % 40}`, label: `연습방 ${(i / 150) % 40}`, messages});
  if (r.status === 429) { await db.prepare('update days set written = 0').run(); i -= 150; continue; }
  if (r.status !== 200) throw new Error(`put ${r.status} ${JSON.stringify(r.body)}`);
  putMs += r.ms; puts++;
}
const size = (await db.prepare('select 1').run()).meta.size_after, all = await db.prepare('select sum(written) as n from days').first();
console.log(`메시지 ${N}개 · 평균 ${Math.round(chars / N)}자 · DB ${(size / 1e6).toFixed(1)}MB · 메시지당 ${Math.round(size / N)}바이트 · 넣기 한 번(150개) ${(putMs / puts).toFixed(0)}ms`);
await db.prepare('update days set written = 0').run();
const one = await post('/put', {room: '-1001000000000', label: '연습방 0', messages: Array.from({length: 150}, (_, k) => ({id: N + k + 1, at: new Date(t * 1000).toISOString(), text: take(length())}))});
console.log(`쓴 줄: 메시지 150개에 ${one.body.written}줄(메시지당 ${(one.body.written / 150).toFixed(1)})`, all.n === null ? '' : '');
const spare = await post('/docs', {limit: 1}); const docText = take(12000);
const before = (await db.prepare('select written from days').first()).written, sizeBefore = (await db.prepare('select 1').run()).meta.size_after;
const doc = await post('/doc', {key: spare.body.items[0].key, text: docText});
console.log(`문서 1개(${docText.length}자) ${doc.body.parts}조각 · 쓴 줄 ${(await db.prepare('select written from days').first()).written - before} · 늘어난 크기 ${(((await db.prepare('select 1').run()).meta.size_after - sizeBefore) / 1000).toFixed(0)}KB(쪽 단위라 어림)`);

// 읽은 줄: 같은 물음을 DB에 바로 던져 D1이 세는 값(rows_read)을 더한다.
const {createStore, blockedRooms} = await import(new URL('../../cloudflare/tg-search/store.mjs', import.meta.url));
for (const query of ['회의', '간담회', '국토 부', '화면 자료 결과', '간담헤', '스크린도오', '텔레그렘', '없는낱말이다']) {
  let read = 0; const add = r => { read += r?.meta?.rows_read || 0; return r; };
  const wrap = s => ({real: s, bind: (...a) => wrap(s.bind(...a)), all: async () => add(await s.all()), run: async () => add(await s.run()), first: async (...a) => { const r = add(await s.all()); return r.results[0] ?? null; }});
  const spy = {prepare: q => wrap(db.prepare(q)), batch: async list => { const r = await db.batch(list.map(x => x.real)); r.forEach(add); return r; }};
  const cpu = process.cpuUsage(), got = await createStore(spy, {blocked: blockedRooms('999')}).find({query, limit: 60}), used = process.cpuUsage(cpu);
  const wire = await post('/find', {query, limit: 60}, true);
  console.log(`찾기 '${query}': ${got.total}건 · 읽은 줄 ${read} · 물음 전체 ${wire.ms.toFixed(0)}ms · 이 쪽 계산 ${((used.user + used.system) / 1000).toFixed(0)}ms(시험 도구 몫 포함)`);
}
await mf.dispose();
