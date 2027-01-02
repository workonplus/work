// 텔레그램 찾기 Worker(find.bokdoong.com). 설계: docs/design/tg-search-d1.md. 앱 주소·공유 주소를 맡는 bokdoong-router와 따로 배포한다(비밀값·저장이 섞이지 않게).
// 입구는 POST 여섯 개뿐이다.
//   읽기(로그인 열쇠): /find 찾기 · /around 앞뒤 대화
//   넣기(비밀값): /put 메시지 · /docs 글자 읽을 문서 · /doc 문서 글자 · /state 수
// 찾는 말과 글은 주소에 싣지 않고, 로그를 남기지 않는다(console 호출 없음, wrangler.toml observability 꺼짐).
import {createKeys, createVerifier, sameSecret} from './auth.mjs';
import {createStore, blockedRooms, bareRoom, LIMITS} from './store.mjs';

export const APP_ORIGIN = 'https://bokdoong.com';
export const SECRET_HEADER = 'x-tg-search-secret';
const READ_BODY = 4 * 1024, PUT_BODY = 256 * 1024;
const READS = new Set(['/find', '/around']), PUTS = new Set(['/put', '/docs', '/doc', '/state']);
const BASE = Object.freeze({'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'"});
const STATUS = {BAD_QUERY: 400, BAD_INPUT: 400, UNAUTHORIZED: 401, ROOM_BLOCKED: 403, FORBIDDEN: 403, NOT_FOUND: 404, FULL: 409, TOO_LARGE: 413, DAY_FULL: 429, NOT_READY: 503, UNAVAILABLE: 503};

async function readJson(req, max) {
  if (Number(req.headers.get('Content-Length') || 0) > max) return {error: 'TOO_LARGE'};
  if (!/^application\/json\b/i.test(req.headers.get('Content-Type') || '') || !req.body) return {error: 'BAD_INPUT'};
  const reader = req.body.getReader(), parts = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel().catch(() => {}); return {error: 'TOO_LARGE'}; }
    parts.push(value);
  }
  const all = new Uint8Array(size); let at = 0;
  for (const p of parts) { all.set(p, at); at += p.byteLength; }
  try {
    const value = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(all));
    return value && typeof value === 'object' && !Array.isArray(value) ? {value} : {error: 'BAD_INPUT'};
  } catch { return {error: 'BAD_INPUT'}; }
}
// 받은 값은 정한 칸만, 정한 모양만. 하나라도 틀리면 묶음 전체를 받지 않는다.
// eslint-disable-next-line no-control-regex
const clean = (v, max) => [...String(v).normalize('NFC').replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, ' ').trim()].slice(0, max).join('');
const only = (o, keys) => o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every(k => keys.includes(k));
const text = v => v === undefined || typeof v === 'string';
const FILE_ID = /^[A-Za-z0-9_-]{10,200}$/, KINDS = new Set(['photo', 'doc', 'video', 'audio', 'other']), DOC_KEY = /^(?:[0-9a-f]{32}|[A-Za-z0-9_-]{10,200})$/;

export function parsePut(b, now) {
  if (!only(b, ['room', 'label', 'back', 'messages']) || typeof b.room !== 'string' || !/^-?\d{1,20}$/.test(b.room) || typeof b.label !== 'string' || !(b.back === undefined || typeof b.back === 'boolean')) return null;
  if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > LIMITS.messages) return null;
  const seen = new Set(), messages = [];
  for (const m of b.messages) {
    if (!only(m, ['id', 'at', 'who', 'text', 'file', 'kind', 'file_id', 'md5'])) return null;
    const at = typeof m.at === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(m.at) ? Math.floor(Date.parse(m.at) / 1000) : NaN;
    if (!Number.isSafeInteger(m.id) || m.id < 1 || seen.has(m.id) || !(at >= Date.UTC(2013, 0, 1) / 1000 && at <= now / 1000 + 86400)) return null;
    if (![m.who, m.text, m.file].every(text) || !(m.kind === undefined || KINDS.has(m.kind)) || !(m.file_id === undefined || FILE_ID.test(m.file_id)) || !(m.md5 === undefined || /^[0-9a-f]{32}$/.test(m.md5))) return null;
    seen.add(m.id);
    const row = {id: m.id, at, who: clean(m.who || '', LIMITS.whoChars), text: clean(m.text || '', LIMITS.bodyChars), fname: clean(m.file || '', LIMITS.nameChars), fkind: m.kind || '', fid: m.file_id || '', md5: m.md5 || ''};
    if (row.text || row.fname || row.fkind) messages.push(row);
  }
  return {room: b.room, label: clean(b.label, LIMITS.labelChars) || '대화방', back: b.back === true, messages};
}

/** 시험은 fetchImpl·now를 넣는다. 공개키 기억은 이 Worker가 떠 있는 동안 함께 쓴다. */
export function createWorker({fetchImpl = (...a) => fetch(...a), now = () => Date.now()} = {}) {
  const keyBox = new Map();
  const keysFor = issuer => { if (!keyBox.has(issuer)) keyBox.set(issuer, createKeys({issuer, fetchImpl, now})); return keyBox.get(issuer); };
  async function answer(req, env, path) {
    const blocked = blockedRooms(env.BLOCKED_ROOMS);
    // 열쇠 확인이 늘 먼저다(준비 안 됐다는 답도 열쇠 있는 쪽에만).
    if (READS.has(path)) {
      const who = await createVerifier({issuer: env.AUTH_ISSUER, ownerId: env.OWNER_ID, botClientId: env.BOT_CLIENT_ID, keys: keysFor(env.AUTH_ISSUER), now})(req.headers.get('Authorization'));
      if (!who) return {error: 'UNAUTHORIZED'};
    } else if (req.headers.has('Origin') || req.headers.has('Authorization') || !await sameSecret(req.headers.get(SECRET_HEADER), env.INGEST_SECRET)) return {error: 'UNAUTHORIZED'};
    if (!env.DB || !blocked) return {error: 'NOT_READY'};
    const got = await readJson(req, READS.has(path) ? READ_BODY : PUT_BODY);
    if (got.error) return got;
    const b = got.value, store = createStore(env.DB, {blocked, now});
    if (path === '/find') {
      if (!only(b, ['query', 'also', 'limit']) || typeof b.query !== 'string' || !(b.also === undefined || Array.isArray(b.also) && b.also.length <= 8 && b.also.every(x => typeof x === 'string' && x.length <= 40))) return {error: 'BAD_INPUT'};
      const limit = b.limit === undefined ? 20 : b.limit;
      if (!Number.isInteger(limit) || limit < 1 || limit > LIMITS.results) return {error: 'BAD_INPUT'};
      return store.find({query: b.query, also: b.also, limit});
    }
    if (path === '/around') {
      const dir = b.dir === undefined ? 'both' : b.dir;
      if (!only(b, ['id', 'dir']) || typeof b.id !== 'string' || !/^[1-9]\d{0,14}$/.test(b.id) || !['both', 'older', 'newer'].includes(dir)) return {error: 'BAD_INPUT'};
      return store.around({id: Number(b.id), dir});
    }
    if (path === '/put') {
      if (blocked.has(bareRoom(b.room))) return {error: 'ROOM_BLOCKED'};
      const put = parsePut(b, now());
      if (!put) return {error: 'BAD_INPUT'};
      return put.messages.length ? store.add(put) : {added: 0, existing: 0, trimmed: 0, full: false};
    }
    if (path === '/docs') return only(b, ['limit']) && Number.isInteger(b.limit) && b.limit >= 1 && b.limit <= 50 ? {items: await store.docsTodo(b.limit)} : {error: 'BAD_INPUT'};
    if (path === '/doc') return only(b, ['key', 'text']) && typeof b.key === 'string' && DOC_KEY.test(b.key) && typeof b.text === 'string' ? store.addDoc({key: b.key, text: clean(b.text.replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n'), LIMITS.docChars)}) : {error: 'BAD_INPUT'};
    return only(b, []) ? store.state() : {error: 'BAD_INPUT'};
  }
  return {
    async fetch(req, env) {
      const path = new URL(req.url).pathname, origin = req.headers.get('Origin');
      const headers = new Headers(BASE);
      headers.set('Vary', 'Origin');
      const reply = (status, body) => new Response(body === null ? null : JSON.stringify(body), {status, headers});
      if (!READS.has(path) && !PUTS.has(path)) return reply(404, {ok: false, error: 'NOT_FOUND'});
      if (READS.has(path) && origin !== null) {
        // 브라우저는 앱 주소 하나에서만(정확히 일치). 봇 서버는 Origin이 없다.
        if (origin !== APP_ORIGIN) return reply(403, {ok: false, error: 'FORBIDDEN'});
        headers.set('Access-Control-Allow-Origin', APP_ORIGIN);
        if (req.method === 'OPTIONS') {
          headers.set('Access-Control-Allow-Methods', 'POST'); headers.set('Access-Control-Allow-Headers', 'authorization, content-type'); headers.set('Access-Control-Max-Age', '86400');
          return reply(204, null);
        }
      }
      if (req.method !== 'POST') return reply(405, {ok: false, error: 'BAD_INPUT'});
      let out;
      try { out = await answer(req, env, path); } catch { out = {error: 'UNAVAILABLE'}; } // 오류 글에는 물음이 들어갈 수 있어 남기지도 돌려주지도 않는다
      return out.error ? reply(STATUS[out.error] || 503, {ok: false, error: out.error}) : reply(200, {ok: true, ...out});
    },
  };
}
