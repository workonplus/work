// 큰 자료 저장 Worker(store.bokdoong.com). 설계: docs/design/big-data-off-supabase.md 7·9절. 앱 주소(bokdoong-router)·텔레그램 찾기와 따로 배포하고 저장도 따로다.
// 입구는 POST 다섯 개뿐이다.
//   읽기(로그인 열쇠): /thumbs/get 작은 사진
//   넣기(비밀값, Edge store-copy만): /thumbs/put 넣기 · /thumbs/drop 지우기 · /thumbs/list 이름 목록(대조) · /wipe 그 작업공간 모두 지우기
// 열쇠 확인은 텔레그램 찾기와 같은 부품을 쓴다(cloudflare/tg-search/auth.mjs). 로그는 남기지 않는다(console 호출 없음, observability 꺼짐).
import {createKeys, createVerifier, sameSecret} from '../tg-search/auth.mjs';

export const APP_ORIGIN = 'https://bokdoong.com';
export const SECRET_HEADER = 'x-store-secret';
// get: 한 번에 CPU 10ms 안에서 줄 수 있는 장수. put: 묶는 값 100개 한도(한 장에 4개). list: 이름만이라 넉넉하다.
export const LIMITS = Object.freeze({get: 12, put: 10, drop: 90, list: 1000, image: 120000});
const READS = new Set(['/thumbs/get']), PUTS = new Set(['/thumbs/put', '/thumbs/drop', '/thumbs/list', '/wipe']);
const READ_BODY = 4 * 1024, PUT_BODY = 1280 * 1024;
const BASE = Object.freeze({'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'"});
const STATUS = {BAD_INPUT: 400, UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, TOO_LARGE: 413, NOT_READY: 503, UNAVAILABLE: 503};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Supabase 표 app_photo_thumbs의 검사와 같다(migration 20261219120000).
const KEY = /^[A-Za-z0-9_-]{10,128}$/, IMAGE = /^UklGR[A-Za-z0-9+/]+={0,2}$/;
const only = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every(k => keys.includes(k));
const keyList = (v, max) => Array.isArray(v) && v.length >= 1 && v.length <= max && new Set(v).size === v.length && v.every(k => typeof k === 'string' && KEY.test(k));
const marks = (n, from) => Array.from({length: n}, (_, i) => `?${from + i}`).join(',');

async function readJson(req, max) {
  if (!/^application\/json\b/i.test(req.headers.get('Content-Type') || '') || !req.body) return {error: 'BAD_INPUT'};
  if (Number(req.headers.get('Content-Length') || 0) > max) return {error: 'TOO_LARGE'};
  const parts = []; let size = 0; // 크기를 밝히지 않은 몸통도 정한 만큼까지만 읽는다
  for await (const part of req.body) { size += part.byteLength; if (size > max) return {error: 'TOO_LARGE'}; parts.push(part); }
  try {
    const value = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(await new Blob(parts).arrayBuffer()));
    return value && typeof value === 'object' && !Array.isArray(value) ? {value} : {error: 'BAD_INPUT'};
  } catch { return {error: 'BAD_INPUT'}; }
}

/** 시험은 fetchImpl·now를 넣는다. 공개키 기억은 이 Worker가 떠 있는 동안 함께 쓴다. */
export function createWorker({fetchImpl = (...a) => fetch(...a), now = () => Date.now()} = {}) {
  const keyBox = new Map();
  const keysFor = issuer => { if (!keyBox.has(issuer)) keyBox.set(issuer, createKeys({issuer, fetchImpl, now})); return keyBox.get(issuer); };
  async function answer(req, env, path) {
    // 열쇠 확인이 늘 먼저다(준비 안 됐다는 답도 열쇠 있는 쪽에만).
    const reading = READS.has(path);
    if (reading) {
      if (!await createVerifier({issuer: env.AUTH_ISSUER, ownerId: env.OWNER_ID, keys: keysFor(env.AUTH_ISSUER), now})(req.headers.get('Authorization'))) return {error: 'UNAUTHORIZED'};
    } else if (req.headers.has('Origin') || req.headers.has('Authorization') || !await sameSecret(req.headers.get(SECRET_HEADER), env.INGEST_SECRET)) return {error: 'UNAUTHORIZED'};
    const db = env.DB, owner = String(env.OWNER_ID || '').toLowerCase();
    if (!db || !UUID.test(owner)) return {error: 'NOT_READY'};
    const got = await readJson(req, reading ? READ_BODY : PUT_BODY);
    if (got.error) return got;
    const b = got.value;
    if (path === '/thumbs/get') {
      if (!only(b, ['keys']) || !keyList(b.keys, LIMITS.get)) return {error: 'BAD_INPUT'};
      const {results} = await db.prepare(`select key, image from thumbs where ws = (select ws from owners where user_id = ?1) and key in (${marks(b.keys.length, 2)})`).bind(owner, ...b.keys).all();
      return {rows: results};
    }
    // 넣기 쪽은 Edge가 Supabase에서 확인한 주인·작업공간을 늘 함께 보낸다. 정해 둔 주인이 아니면 비밀값이 맞아도 받지 않는다.
    if (typeof b.user !== 'string' || typeof b.ws !== 'string' || !UUID.test(b.ws) || !UUID.test(b.user)) return {error: 'BAD_INPUT'};
    if (b.user !== owner) return {error: 'FORBIDDEN'};
    if (path === '/thumbs/put') {
      if (!only(b, ['user', 'ws', 'rows']) || !Array.isArray(b.rows) || !keyList(b.rows.map(r => r?.key), LIMITS.put)) return {error: 'BAD_INPUT'};
      if (!b.rows.every(r => only(r, ['key', 'image']) && typeof r.image === 'string' && r.image.length >= 16 && r.image.length <= LIMITS.image && IMAGE.test(r.image))) return {error: 'BAD_INPUT'};
      const at = Math.floor(now() / 1000);
      // 짝이 같으면 쓰지 않고, 그림도 달라졌을 때만 쓴다(하루 쓰기 한도).
      await db.batch([
        db.prepare('insert into owners (user_id, ws) values (?1, ?2) on conflict (user_id) do update set ws = excluded.ws where ws <> excluded.ws').bind(owner, b.ws),
        ...b.rows.map(r => db.prepare('insert into thumbs (ws, key, image, at) values (?1, ?2, ?3, ?4) on conflict (ws, key) do update set image = excluded.image, at = excluded.at where image <> excluded.image').bind(b.ws, r.key, r.image, at)),
      ]);
      return {saved: b.rows.length};
    }
    if (path === '/thumbs/drop') {
      if (!only(b, ['user', 'ws', 'keys']) || !keyList(b.keys, LIMITS.drop)) return {error: 'BAD_INPUT'};
      await db.prepare(`delete from thumbs where ws = ?1 and key in (${marks(b.keys.length, 2)})`).bind(b.ws, ...b.keys).run();
      return {dropped: true};
    }
    if (path === '/thumbs/list') {
      const after = b.after === undefined ? '' : b.after;
      if (!only(b, ['user', 'ws', 'after', 'sums']) || !(after === '' || typeof after === 'string' && KEY.test(after)) || !(b.sums === undefined || keyList(b.sums, LIMITS.put))) return {error: 'BAD_INPUT'};
      // sums: 표본 몇 장의 내용 지문(대조). 그림 자체는 이 비밀값으로 읽을 수 없다.
      if (b.sums) {
        const {results} = await db.prepare(`select key, image from thumbs where ws = ?1 and key in (${marks(b.sums.length, 2)})`).bind(b.ws, ...b.sums).all();
        return {sums: Object.fromEntries(await Promise.all(results.map(async r => [r.key, await sumOf(r.image)])))};
      }
      const {results} = await db.prepare('select key from thumbs where ws = ?1 and key > ?2 order by key limit ?3').bind(b.ws, after, LIMITS.list).all();
      return {keys: results.map(r => r.key), more: results.length === LIMITS.list};
    }
    if (!only(b, ['user', 'ws', 'confirm']) || b.confirm !== 'delete all') return {error: 'BAD_INPUT'};
    await db.batch([db.prepare('delete from thumbs where ws = ?1').bind(b.ws), db.prepare('delete from owners where ws = ?1').bind(b.ws)]);
    return {wiped: true};
  }
  return {
    async fetch(req, env) {
      const path = new URL(req.url).pathname, origin = req.headers.get('Origin');
      const headers = new Headers(BASE);
      headers.set('Vary', 'Origin');
      const reply = (status, body) => new Response(body === null ? null : JSON.stringify(body), {status, headers});
      if (!READS.has(path) && !PUTS.has(path)) return reply(404, {ok: false, error: 'NOT_FOUND'});
      if (READS.has(path)) {
        // 읽기는 앱 주소 한 곳의 화면만(정확히 일치). 출처가 없는 부름도 받지 않는다.
        if (origin !== APP_ORIGIN) return reply(403, {ok: false, error: 'FORBIDDEN'});
        headers.set('Access-Control-Allow-Origin', APP_ORIGIN);
        if (req.method === 'OPTIONS') {
          headers.set('Access-Control-Allow-Methods', 'POST'); headers.set('Access-Control-Allow-Headers', 'authorization, content-type'); headers.set('Access-Control-Max-Age', '86400');
          return reply(204, null);
        }
      }
      if (req.method !== 'POST') return reply(405, {ok: false, error: 'BAD_INPUT'});
      let out;
      try { out = await answer(req, env, path); } catch { out = {error: 'UNAVAILABLE'}; } // 한도를 넘은 오류도 여기로 온다. 오류 글에는 파일 번호가 들어갈 수 있어 남기지도 돌려주지도 않는다
      return out.error ? reply(STATUS[out.error] || 503, {ok: false, error: out.error}) : reply(200, {ok: true, ...out});
    },
  };
}
/** 내용 지문(대조용): SHA-256 앞 16자. Edge store-copy가 같은 계산을 한다. */
export async function sumOf(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(d.subarray(0, 8), x => x.toString(16).padStart(2, '0')).join('');
}
