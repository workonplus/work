// 폰 위젯 자동 로그인: auth-handoff widget_seal(docs/design/phone-widget-auth.md 12절).
// 실제 Edge 코드를 독립 JS 환경에서 돌리고 Auth·REST 전송만 가짜로 바꾼다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { accessToken, handoffSource as source, runHandoff } from './helpers/auth-handoff.mjs';

const SUBJECT = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const SB = 'https://auth.example.invalid';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
function harness({ user = { id: SUBJECT, email: 'owner@example.invalid' }, userStatus = 200, link = null, linkStatus = 200, verify = null, verifyStatus = 200, claim = true, iat = now => Math.floor(now / 1000) } = {}) {
  // 한 시험 안에서는 시각이 흐르지 않는다: 열쇠를 만든 때와 함수가 재는 때 사이에 초가 넘어가면 경계(61초 앞선 열쇠 = 거절)가 60초로 줄어 흔들렸다.
  const at = Date.now();
  class Clock extends Date { static now() { return at; } }
  let handler, claims = 0, refreshes = 0;
  const calls = [];
  const logs = [];
  const used = new Set();
  const Deno = {
    env: { get: key => ({ SUPABASE_URL: SB, SUPABASE_SERVICE_ROLE_KEY: 'synthetic-test-only', SUPABASE_ANON_KEY: 'synthetic-public' })[key] },
    serve: fn => { handler = fn; }
  };
  const fetch = async (url, init = {}) => {
    calls.push(url);
    if (url === SB + '/auth/v1/user') {
      assert.match(init.headers.Authorization, /^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.synthetic$/);
      assert.equal(init.headers.apikey, 'synthetic-public');
      return json(user, userStatus);
    }
    if (url === SB + '/auth/v1/admin/generate_link') {
      // 서비스 키는 서버 안에서만 Auth 관리자 요청에 쓴다. 메일을 보내지 않는 링크 만들기이고, 주소는 Auth가 확인한 사용자 것만.
      assert.equal(init.headers.Authorization, 'Bearer synthetic-test-only');
      const body = JSON.parse(init.body);
      assert.deepEqual(body, { type: 'magiclink', email: user.email });
      return json(link ?? { id: SUBJECT, email: user.email, hashed_token: 'synthetic-hash', action_link: 'https://synthetic-private-link' }, linkStatus);
    }
    if (url === SB + '/auth/v1/verify') {
      assert.equal(init.headers.apikey, 'synthetic-public');
      assert.deepEqual(JSON.parse(init.body), { type: 'magiclink', token_hash: 'synthetic-hash' });
      return json(verify ?? { access_token: 'synthetic-widget-access', refresh_token: 'synthetic-widget-refresh', expires_in: 3600, user: { id: SUBJECT } }, verifyStatus);
    }
    if (url === SB + '/rest/v1/rpc/app_consume_auth_handoff') {
      // 한 번 쓰기 표: 같은 nonce는 두 번째부터 거절한다.
      claims++;
      const nonce = JSON.parse(init.body).p_nonce;
      if (!claim || used.has(nonce)) return json(false);
      used.add(nonce);
      return json(true);
    }
    if (url === SB + '/auth/v1/token?grant_type=refresh_token') {
      assert.equal(JSON.parse(init.body).refresh_token, 'synthetic-widget-refresh');
      refreshes++;
      return json({ access_token: 'synthetic-access-2', refresh_token: 'synthetic-refresh-2', expires_in: 3600, user: { id: SUBJECT } });
    }
    throw new Error('unexpected ' + url);
  };
  runHandoff(source, { Deno, fetch, Date: Clock, logs });
  const send = (body, { origin = 'https://bokdoong.com', auth = true } = {}) => handler(new Request('https://edge.example.invalid/auth-handoff', {
    method: 'POST',
    headers: { ...(origin === null ? {} : { Origin: origin }), 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + accessToken({ iat: iat(at), email: 'owner@example.invalid' }) } : {}) },
    body: JSON.stringify(body)
  }));
  return { send, calls, logs, claims: () => claims, refreshes: () => refreshes };
}

test('로그인된 사용자는 위젯 전용 새 세션을 봉인으로만 받고, consume으로 그 세션이 열린다', async () => {
  const h = harness();
  const r = await h.send({ action: 'widget_seal', user: OTHER, email: 'other@example.invalid' });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
  const text = await r.text();
  // 원문 토큰·링크·메일 주소는 응답에 없다.
  assert.doesNotMatch(text, /synthetic-|access_token|refresh_token|example\.invalid/);
  const { token } = JSON.parse(text);
  assert.match(token, /^[A-Za-z0-9_-]{16,}$/);
  const c = await h.send({ action: 'consume', token }, { auth: false });
  assert.equal(c.status, 200);
  assert.equal((await c.json()).session.user.id, SUBJECT);
});

test('허용 Origin이 아니거나 로그인이 없으면 Auth 관리자 요청을 하지 않는다', async () => {
  for (const origin of ['https://evil.example', null, 'null', 'https://www.bokdoong.com']) {
    const h = harness();
    assert.equal((await h.send({ action: 'widget_seal' }, { origin })).status, 403);
    assert.deepEqual(h.calls, []);
  }
  const noAuth = harness();
  assert.equal((await noAuth.send({ action: 'widget_seal' }, { auth: false })).status, 400);
  assert.deepEqual(noAuth.calls, []);
  const badAccess = harness({ userStatus: 401 });
  assert.equal((await badAccess.send({ action: 'widget_seal' })).status, 401);
  assert.deepEqual(badAccess.calls, [SB + '/auth/v1/user']);
});

test('익명·메일 없는 사용자는 거절하고 링크를 만들지 않는다', async () => {
  for (const user of [{ id: SUBJECT, email: 'a@example.invalid', is_anonymous: true }, { id: SUBJECT, email: '' }, { id: SUBJECT }, { id: 'bad', email: 'a@example.invalid' }]) {
    const h = harness({ user });
    assert.equal((await h.send({ action: 'widget_seal' })).status, 401);
    assert.deepEqual(h.calls, [SB + '/auth/v1/user']);
  }
});

test('링크·확인 결과가 다른 사용자이거나 실패하면 봉인을 주지 않고 내부 내용을 내보내지 않는다', async () => {
  const cases = [
    { linkStatus: 500, link: { msg: 'synthetic-private-detail' } },
    { link: { id: OTHER, hashed_token: 'synthetic-hash' } },
    { link: { id: SUBJECT } },
    { verifyStatus: 400, verify: { error_description: 'synthetic-private-detail' } },
    { verify: { access_token: 'x', refresh_token: 'synthetic-widget-refresh', user: { id: OTHER } } },
    { verify: { access_token: 'x', user: { id: SUBJECT } } }
  ];
  for (const options of cases) {
    const h = harness(options);
    const r = await h.send({ action: 'widget_seal' });
    assert.equal(r.status, 502);
    const text = await r.text();
    assert.doesNotMatch(text, /synthetic-|access_token|refresh_token|hashed/);
    assert.equal(h.calls.includes(SB + '/rest/v1/rpc/app_consume_auth_handoff'), false);
  }
});

test('supabase-js 모양(properties.hashed_token, user.id)의 링크 응답도 받는다', async () => {
  const h = harness({ link: { properties: { hashed_token: 'synthetic-hash' }, user: { id: SUBJECT } } });
  assert.equal((await h.send({ action: 'widget_seal' })).status, 200);
});

// 앱이 만든 확인 값(32바이트 → base64url 43자)과 그 지문(SHA-256 base64url 43자).
const pair = () => {
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
};
const LINK = SB + '/auth/v1/admin/generate_link';
const count = (h, url) => h.calls.filter(u => u === url).length;

test('확인 값의 지문과 함께 받은 봉인은 맞는 확인 값이 있어야 한 번만 열린다', async () => {
  const h = harness();
  const { verifier, challenge } = pair();
  const r = await h.send({ action: 'widget_seal', challenge });
  assert.equal(r.status, 200);
  const { token } = await r.json();
  const wrong = [{}, { verifier: pair().verifier }, { verifier: '' }, { verifier: 7 }, { verifier: verifier.slice(0, 42) }, { verifier: verifier + '=' }, { verifier: challenge }];
  for (const extra of wrong) {
    const c = await h.send({ action: 'consume', token, ...extra }, { auth: false });
    assert.equal(c.status, 401, JSON.stringify(Object.keys(extra)));
    assert.equal((await c.json()).error, 'invalid_handoff');
  }
  assert.equal(h.claims(), 0, '틀린 확인 값으로는 한 번 쓰기 표를 건드리지 않는다');
  assert.equal(h.refreshes(), 0);
  const ok = await h.send({ action: 'consume', token, verifier }, { auth: false });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).session.user.id, SUBJECT);
  assert.equal(h.claims(), 1);
  assert.equal(h.refreshes(), 1);
  const again = await h.send({ action: 'consume', token, verifier }, { auth: false });
  assert.equal(again.status, 401);
  assert.equal(h.refreshes(), 1);
  assert.deepEqual(h.logs.map(l => JSON.parse(l)), [{ fn: 'auth-handoff', path: 'bound_consume' }]);
});

test('방금 갱신한 로그인으로 부를 때만 만든다: 120초를 넘겼거나 60초 넘게 앞선 열쇠는 링크를 만들지 않는다', async () => {
  for (const [shift, status] of [[-121, 401], [-119, 200], [0, 200], [59, 200], [61, 401]]) {
    const h = harness({ iat: now => Math.floor(now / 1000) + shift });
    const r = await h.send({ action: 'widget_seal', challenge: pair().challenge });
    assert.equal(r.status, status, String(shift));
    if (status === 401) {
      assert.equal((await r.json()).error, 'fresh_login_needed');
      assert.equal(count(h, LINK), 0, String(shift));
    }
  }
  for (const iat of [undefined, null, '1', 1.5]) {
    const h = harness({ iat: () => iat });
    assert.equal((await h.send({ action: 'widget_seal' })).status, 401);
    assert.equal(count(h, LINK), 0);
  }
});

test('확인 값 지문의 모양이 틀리면 400이고 링크를 만들지 않는다', async () => {
  const { challenge } = pair();
  for (const bad of ['', 'short', challenge.slice(1), challenge + 'a', challenge.slice(1) + '=', 7, {}, [challenge], true]) {
    const h = harness();
    const r = await h.send({ action: 'widget_seal', challenge: bad });
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.equal(count(h, LINK), 0);
    assert.deepEqual(h.logs, []);
  }
});

test('지문 없는 요청은 지금처럼 되고, 기록에는 길 이름만 남는다', async () => {
  const h = harness();
  const r = await h.send({ action: 'widget_seal' });
  assert.equal(r.status, 200);
  const { token } = await r.json();
  assert.deepEqual(h.logs.map(l => JSON.parse(l)), [{ fn: 'auth-handoff', path: 'legacy_widget_seal' }]);
  const c = await h.send({ action: 'consume', token }, { auth: false });
  assert.equal(c.status, 200);
  assert.deepEqual(h.logs.map(l => JSON.parse(l)), [{ fn: 'auth-handoff', path: 'legacy_widget_seal' }, { fn: 'auth-handoff', path: 'legacy_consume' }]);
  // 기록에 사람 id·메일·열쇠·봉인이 없다.
  const text = h.logs.join('\n');
  assert.doesNotMatch(text, /synthetic|example\.invalid|0000-4000|eyJ/);
  assert.equal(text.includes(SUBJECT), false);
  assert.equal(text.includes(token), false);
});

test('확인 값을 낸 앱에는 지문 없는 봉인을 열어 주지 않는다(검사를 건너뛰는 길 없음), 한 번 쓰기 표도 그대로다', async () => {
  const h = harness();
  const { token } = await (await h.send({ action: 'widget_seal' })).json();
  for (const verifier of [pair().verifier, '', null, 7]) {
    const r = await h.send({ action: 'consume', token, verifier }, { auth: false });
    assert.equal(r.status, 401);
    assert.equal((await r.json()).error, 'invalid_handoff');
  }
  assert.equal(h.claims(), 0);
  assert.equal(h.refreshes(), 0);
  // 옛 앱(0.5.64까지)은 확인 값 칸을 보내지 않는다: 그대로 열린다.
  assert.equal((await h.send({ action: 'consume', token }, { auth: false })).status, 200);
});
