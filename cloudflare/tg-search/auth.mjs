// 텔레그램 찾기 Worker의 열쇠 확인(설계 docs/design/tg-search-d1.md 6절). 읽기 = 로그인 열쇠의 서명·발급자·만료 + 주인 한 사람, 넣기 = 따로 둔 비밀값.
// 서명은 공개키 방식(ES256·RS256)만 받는다. 'none'이나 대칭키(HS256)는 거절한다 — 대칭키를 받으려면 열쇠를 만들 수 있는 비밀값을 여기 두어야 하기 때문이다.
const ALGS = Object.freeze({
  ES256: {key: {name: 'ECDSA', namedCurve: 'P-256'}, verify: {name: 'ECDSA', hash: 'SHA-256'}, fits: k => k.kty === 'EC' && k.crv === 'P-256'},
  RS256: {key: {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, verify: {name: 'RSASSA-PKCS1-v1_5'}, fits: k => k.kty === 'RSA'},
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SKEW = 30, KEYS_TTL = 10 * 60, KEYS_GAP = 60;
const bytes = part => {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) throw new Error('part');
  return Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
};
const json = part => JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes(part)));

/** 발급자의 공개키 목록을 받아 잠깐 기억한다. 모르는 kid가 와도 1분에 한 번만 다시 받는다. */
export function createKeys({issuer, fetchImpl = fetch, now = () => Date.now()}) {
  let list = null, at = 0, asked = -Infinity, flight = null;
  const load = () => flight ||= (async () => {
    asked = now() / 1000;
    try {
      const res = await fetchImpl(`${issuer}/.well-known/jwks.json`, {headers: {Accept: 'application/json'}, redirect: 'manual', signal: AbortSignal.timeout(5000)});
      if (!res.ok) return;
      const body = await res.json();
      if (Array.isArray(body?.keys)) { list = body.keys; at = now() / 1000; }
    } catch { /* 못 받으면 앞서 받은 것으로만 본다 */ } finally { flight = null; }
  })();
  return async (kid, alg) => {
    const find = () => list?.find(k => k?.kid === kid && (!k.alg || k.alg === alg) && (!k.use || k.use === 'sig') && ALGS[alg].fits(k));
    const t = now() / 1000;
    if ((t - at > KEYS_TTL || !find()) && t - asked >= (list ? KEYS_GAP : 5)) await load();
    else if (flight) await flight;
    // 다시 받지 못한 채 하루가 지난 공개키는 쓰지 않는다(바뀐 열쇠를 계속 믿지 않게).
    if (now() / 1000 - at > 86400) return null;
    return find() || null;
  };
}

/**
 * 로그인 열쇠 확인. 통과하면 {via: 'app' | 'bot'}, 아니면 null.
 * app = 앱의 일반 로그인(client_id 없음), bot = 개인 봇의 위임 열쇠(client_id가 봇 연결의 것과 정확히 같음). 다른 AI 연결의 위임 열쇠는 거절한다.
 */
export function createVerifier({issuer, ownerId, botClientId = '', keys, now = () => Date.now()}) {
  return async header => {
    if (!UUID.test(ownerId || '') || !/^https:\/\//.test(issuer || '')) return null;
    const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(String(header || ''))?.[1];
    if (!token || token.length > 8192) return null;
    try {
      const [h, p, s] = token.split('.'), head = json(h), claims = json(p);
      const alg = Object.hasOwn(ALGS, head?.alg) ? ALGS[head.alg] : null;
      if (!alg || typeof head.kid !== 'string' || head.crit !== undefined) return null;
      const jwk = await keys(head.kid, head.alg);
      if (!jwk) return null;
      const key = await crypto.subtle.importKey('jwk', {kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, n: jwk.n, e: jwk.e}, alg.key, false, ['verify']);
      if (!await crypto.subtle.verify(alg.verify, key, bytes(s), new TextEncoder().encode(`${h}.${p}`))) return null;
      const t = now() / 1000;
      if (claims.iss !== issuer) return null;
      if (!(Number.isFinite(claims.exp) && claims.exp > t - SKEW)) return null;
      if (claims.nbf !== undefined && !(Number.isFinite(claims.nbf) && claims.nbf <= t + SKEW)) return null;
      if (claims.iat !== undefined && !(Number.isFinite(claims.iat) && claims.iat <= t + SKEW)) return null;
      if (claims.role !== 'authenticated' || !(Array.isArray(claims.aud) ? claims.aud : [claims.aud]).includes('authenticated')) return null;
      if (claims.is_anonymous === true || String(claims.sub || '').toLowerCase() !== ownerId.toLowerCase()) return null;
      if (claims.client_id === undefined || claims.client_id === null || claims.client_id === '') return {via: 'app'};
      return botClientId && claims.client_id === botClientId ? {via: 'bot'} : null;
    } catch { return null; }
  };
}

const digest = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
/** 비밀값 비교: 해시끼리 끝까지 비교해 걸리는 시간이 같다. 정한 값이 짧거나 없으면 늘 거절. */
export async function sameSecret(given, expected) {
  if (typeof given !== 'string' || typeof expected !== 'string' || expected.length < 32) return false;
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
