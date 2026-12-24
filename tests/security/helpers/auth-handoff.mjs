// Execute the actual Edge handler in independent JS contexts. Only outbound
// Auth/REST transports are replaced; integration tests route REST into Postgres.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { webcrypto } from 'node:crypto';
// MCP-Claude읽기 M-2: 지운 import 대신 실제 위임 열쇠 거절 검사를 그대로 넘긴다.
import { isDelegatedToken, tokenClaims } from '../../../supabase/functions/_shared/delegated-token-guard.mjs';
// 봉인 열고 닫기도 진짜 것을 그대로 넘긴다.
import { openBox, sealBox } from '../../../supabase/functions/_shared/sealed-box.mjs';
export const SUBJECT = '00000000-0000-4000-8000-000000000001';
export const OTHER = '00000000-0000-4000-8000-000000000002';
export const ORIGIN = 'https://desk.bokdoong.com';
// 지어낸 접근 열쇠(JWT 모양, 서명 없음). iat(초)를 정할 수 있다. Auth 확인은 가짜 전송이 대신한다.
export function accessToken(claims = {}) {
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return [part({ alg: 'none', typ: 'JWT' }), part({ sub: SUBJECT, role: 'authenticated', iat: Math.floor(Date.now() / 1000), ...claims }), 'synthetic'].join('.');
}
// 실제 함수 원문을 독립 환경에서 돌린다. 지운 import 자리에 진짜 공용 함수를 넘기고, 기록(console.log)은 logs에 모은다.
export function runHandoff(source, { Deno, fetch, Date: Clock = Date, logs = [] }) {
  const quiet = { log: line => logs.push(String(line)), warn() {}, error() {}, info() {} };
  new Function('Deno', 'fetch', 'crypto', 'Date', 'console', 'isDelegatedToken', 'tokenClaims', 'sealBox', 'openBox', source)(Deno, fetch, webcrypto, Clock, quiet, isDelegatedToken, tokenClaims, sealBox, openBox);
  return logs;
}
export const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
const raw = readFileSync(new URL('../../../supabase/functions/auth-handoff/index.ts', import.meta.url), 'utf8');
const source = stripTypeScriptTypes(raw.replace(/^import .*\r?\n/gm, ''), { mode: 'strip' });
export const handoffSource = source;
export function harness({ consume = async () => true, refreshUser = SUBJECT, refreshError = false, invalidAccess = false, refreshThrows = false, env = {} } = {}) {
  let handler, offset = 0, refreshes = 0, claims = 0;
  const logs = [];
  class Clock extends Date { static now() { return Date.now() + offset; } }
  const Deno = {
    env: { get: key => ({ SUPABASE_URL: 'https://auth.example.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-test-only', SUPABASE_ANON_KEY: 'synthetic-public', ...env })[key] },
    serve: fn => { handler = fn; }
  };
  const fetch = async (url, init) => {
    if (url.startsWith('https://auth.example.invalid/auth/v1/')) assert.equal(init.headers.apikey, 'synthetic-public', 'Auth calls use the public key, never the service key');
    if (url === 'https://auth.example.invalid/auth/v1/user') return json({ id: SUBJECT }, invalidAccess ? 401 : 200);
    if (url === 'https://auth.example.invalid/rest/v1/rpc/app_consume_auth_handoff') {
      claims++;
      assert.equal(init.headers.Authorization, 'Bearer synthetic-test-only');
      assert.equal(init.headers.apikey, 'synthetic-test-only');
      return consume(JSON.parse(init.body), init.signal);
    }
    assert.equal(url, 'https://auth.example.invalid/auth/v1/token?grant_type=refresh_token');
    assert.equal(JSON.parse(init.body).refresh_token, 'synthetic-refresh');
    refreshes++;
    if (refreshThrows) throw new Error('synthetic-private-network-detail');
    return refreshError ? json({ error_description: 'synthetic-private-upstream-detail' }, 400) : json({ access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', expires_in: 3600, user: { id: refreshUser } });
  };
  runHandoff(source, { Deno, fetch, Date: Clock, logs });
  const send = (body, { origin = ORIGIN, method = 'POST', auth = false } = {}) => handler(new Request('https://edge.example.invalid/auth-handoff', {
    method,
    headers: { ...(origin === null ? {} : { Origin: origin }), 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + accessToken() } : {}) },
    ...(['OPTIONS', 'GET'].includes(method) ? {} : { body: JSON.stringify(body) })
  }));
  return { send, advance: ms => { offset += ms; }, refreshes: () => refreshes, claims: () => claims, logs };
}
export async function issue(h) {
  const r = await h.send({ action: 'seal', refresh_token: 'synthetic-refresh' }, { auth: true });
  assert.equal(r.status, 200);
  return (await r.json()).token;
}
// Independent encrypted fixtures exercise the real decrypt/validate path.
export async function sealedFixture(payload) {
  const seed = new TextEncoder().encode('kptu-auth-handoff-v1:synthetic-test-only');
  const digest = await webcrypto.subtle.digest('SHA-256', seed);
  const key = await webcrypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const cipher = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return Buffer.concat([iv, Buffer.from(cipher)]).toString('base64url');
}
