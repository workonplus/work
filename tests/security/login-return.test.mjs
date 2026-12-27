// 로그인에서 돌아온 값은 이 브라우저(또는 폰 앱 안 화면)가 시작한 로그인일 때만 받는다(PKCE).
// 진짜 runtime-client.js·auth-bootstrap.js·auth-service.js·login.js를 VM에서 돌린다. 저장소는 지어낸 것 하나를 여러 '탭'이 함께 쓴다.
// 지어낸 서버는 Supabase Auth처럼 코드마다 지문을 기억하고, 짝 값이 맞을 때만 한 번 로그인 정보를 준다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash, randomUUID, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../../app/' + path, import.meta.url), 'utf8');
const SRC = { runtime: read('runtime-client.js'), bootstrap: read('auth-bootstrap.js'), service: read('auth-service.js'), nativeReturn: read('login/native-google-return.js'), login: read('login/login.js') };
const SESSION = 'kptu_collab_session_v1', PENDING = 'kptu_login_pending_v1';
const ROOT = 'https://desk.bokdoong.com/work/app/';
const LR = 'synthetic-number-01', CODE = randomUUID();
const stored = sub => JSON.stringify({ access_token: 'kept-access', refresh_token: 'kept', expires_at: 4e9, user: { id: sub } });
const s256 = v => createHash('sha256').update(v).digest('base64url');
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

/** 한 기기(저장소·시계 하나)와 지어낸 서버. open()은 새 탭 하나를 연다. */
function device() {
  const storage = new Map(), clock = { now: Date.now() }, codes = new Map(), posts = [], printed = [];
  let writable = true;
  const net = { mode: 'ok', gate: null };
  const FakeDate = class extends Date { static now() { return clock.now; } };
  async function server(url, init) {
    const body = JSON.parse(init.body);
    posts.push({ url: String(url), body, headers: init.headers });
    if (net.gate) await net.gate;
    if (net.mode === 'throw') throw new Error('synthetic-private');
    const reply = (status, data) => new Response(JSON.stringify(data), { status });
    if (net.mode !== 'ok') return reply(net.mode, { message: 'synthetic-private' });
    const known = codes.get(body.auth_code);
    if (!known || known.challenge !== s256(body.code_verifier)) return reply(400, { message: 'synthetic-private' });
    codes.delete(body.auth_code);
    return reply(200, { access_token: 'access-' + known.user, refresh_token: 'refresh', expires_in: 3600, token_type: 'bearer', provider_token: 'synthetic-provider', user: { id: known.user } });
  }
  function open(url, { ua = 'Chrome', random = null } = {}) {
    const location = new URL(url), went = [], writes = [], hrefs = [];
    const elements = { '#authStatus': { textContent: '' }, '#googleLoginBtn': {} };
    const window = { addEventListener() {}, dispatchEvent: e => writes.push(e.detail?.session?.user?.id || null) };
    const fetch = (u, init) => { hrefs.push(location.href); return server(u, init); };
    window.fetch = fetch;
    const page = { get href() { return location.href; }, set href(v) { went.push(v); }, get hash() { return location.hash; }, get search() { return location.search; }, get pathname() { return location.pathname; }, get origin() { return location.origin; }, replace: v => went.push(v) };
    const print = (...a) => printed.push(a.map(String).join(' '));
    const ctx = vm.createContext({ window, location: page, URL, URLSearchParams, fetch, console: { log: print, warn: print, error: print, info: print }, setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref?.(); return t; }, clearTimeout, performance, AbortController, FormData, Response, TextEncoder, atob, btoa, Date: FakeDate,
      crypto: { subtle: webcrypto.subtle, getRandomValues: a => (random && random.length === a.length ? (a.set(random), a) : webcrypto.getRandomValues(a)) },
      navigator: { userAgent: ua }, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
      history: { replaceState: (_, __, path) => { location.href = new URL(path, location).href; } }, document: { querySelector: q => elements[q] || null },
      localStorage: { getItem: k => storage.get(k) ?? null, removeItem: k => storage.delete(k), key: i => [...storage.keys()][i], get length() { return storage.size; },
        setItem: (k, v) => { if (!writable) throw new Error('blocked'); storage.set(k, v); } } });
    const run = name => vm.runInContext(`(async()=>{${SRC[name]}\n})()`, ctx);
    return { run, location, went, writes, hrefs, elements, get rt() { return window.KPTURuntime; }, auth: () => window.KPTUAuth, app: async () => { await run('runtime'); const done = await window.KPTURuntime.login.ready; await run('bootstrap'); return done; } };
  }
  /** 로그인 화면을 열고 버튼을 누른다. user = 구글에서 고를 계정. 돌아올 주소(서버가 code를 붙인 것)를 준다. */
  async function press({ user = 'mine', ret = ROOT + '?view=calendar', ...opts } = {}) {
    const tab = open(ROOT + 'login/?again=1&return=' + encodeURIComponent(ret), opts);
    for (const n of ['runtime', 'bootstrap', 'service', 'nativeReturn', 'login']) await tab.run(n);
    const go = async who => {
      const before = tab.went.length;
      await tab.elements['#googleLoginBtn'].onclick();
      if (tab.went.length === before) return null;
      const asked = new URL(tab.went.at(-1)), code = randomUUID();
      codes.set(code, { challenge: asked.searchParams.get('code_challenge'), user: who });
      const back = new URL(asked.searchParams.get('redirect_to'));
      back.searchParams.set('code', code);
      back.searchParams.sort(); // 서버는 칸 순서를 바꿔 돌려준다
      return { asked, back, code, lr: back.searchParams.get('lr'), href: back.href };
    };
    return { tab, go, ...(await go(user)) };
  }
  return { storage, clock, open, press, posts, printed, net, codes, rows: () => JSON.parse(storage.get(PENDING) || '[]'), block: () => { writable = false; } };
}
const user = d => JSON.parse(d.storage.get(SESSION) || 'null')?.user?.id ?? null;
const HASH = '#access_token=synthetic-access&refresh_token=synthetic-refresh&expires_in=3600&token_type=bearer';
const RETURNS = { '코드': `?code=${CODE}&lr=${LR}`, '번호 없는 코드': `?code=${CODE}`, '폰 앱 칸': `?handoff=${CODE}&reason=${LR}`, '옛 봉인': '?handoff=' + 'x_'.repeat(100), '주소 # 뒤 열쇠': HASH, '섞인 값': `?handoff=${CODE}&reason=${LR}&code=${CODE}${HASH}` };

for (const [name, suffix] of Object.entries(RETURNS)) test(`시작하지 않은 로그인 값은 무시하고 주소에서 지운다 — ${name}`, async () => {
  for (const before of [null, stored('mine')]) {
    const d = device();
    if (before) d.storage.set(SESSION, before);
    const tab = d.open(ROOT + suffix);
    assert.equal(await tab.app(), false);
    assert.equal(d.posts.length, 0);
    assert.deepEqual(tab.writes, []);
    assert.equal(d.storage.get(SESSION) ?? null, before, '있던 로그인 그대로');
    assert.equal(tab.location.href, ROOT);
    assert.equal(tab.elements['#authStatus'].textContent, '');
  }
});

test('버튼을 누른 로그인: 코드와 짝 값을 한 번 내고 저장한다. 같은 주소를 다시 열면 아무 일도 없다', async () => {
  const d = device();
  const p = await d.press();
  assert.equal(p.asked.origin + p.asked.pathname, 'https://xmlkxfjeagycwttklxjw.supabase.co/auth/v1/authorize');
  assert.equal(p.asked.searchParams.get('code_challenge_method'), 's256');
  assert.match(p.asked.searchParams.get('code_challenge'), /^[A-Za-z0-9_-]{43}$/);
  const [row] = d.rows();
  assert.ok(!p.asked.href.includes(row.v), '짝 값은 주소에 싣지 않는다');
  const tab = d.open(p.href);
  assert.equal(await tab.app(), true);
  assert.equal(d.posts.length, 1);
  assert.match(d.posts[0].url, /\/auth\/v1\/token\?grant_type=pkce$/);
  assert.deepEqual(d.posts[0].body, { auth_code: p.code, code_verifier: row.v });
  assert.deepEqual(tab.hrefs, [ROOT + '?view=calendar'], '요청 전에 주소부터 지운다');
  assert.deepEqual(tab.writes, ['mine']);
  assert.ok(!d.storage.get(SESSION).includes('synthetic-provider'));
  assert.deepEqual(d.rows(), []);
  const again = d.open(p.href);
  assert.equal(await again.app(), false);
  assert.equal(d.posts.length, 1);
});

test('다른 번호의 줄만 있거나 10분이 지났으면 내지 않는다. 다른 줄은 그대로 남는다', async () => {
  const d = device();
  const p = await d.press();
  await d.open(ROOT + `?code=${CODE}&lr=${LR}`).app();
  assert.equal(d.posts.length, 0);
  assert.equal(d.rows().length, 1);
  d.clock.now += 10 * 60 * 1000 + 1000;
  await d.open(p.href).app();
  assert.equal(d.posts.length, 0);
  assert.equal(user(d), null);
});

test('다른 브라우저가 시작한 코드는 짝이 맞지 않아 로그인되지 않고, 내 로그인은 그대로 이어진다', async () => {
  const mine = device(), other = device();
  const p = await mine.press(), foreign = await other.press({ user: 'other' });
  mine.codes.set(foreign.code, other.codes.get(foreign.code));
  await mine.open(ROOT + '?code=' + foreign.code).app();
  assert.equal(user(mine), null);
  assert.equal(mine.rows().length, 1, '번호 없는 값은 기다리는 줄을 지우지 않는다');
  assert.equal(await mine.open(p.href).app(), true);
  assert.equal(user(mine), 'mine');
});

test('돌아오는 길에 번호 칸이 빠져도 내 짝 값으로 로그인된다(브라우저·폰 앱)', async () => {
  for (const app of [false, true]) {
    const d = device();
    const p = await d.press(), late = await d.press();
    const tab = d.open(ROOT + (app ? '?handoff=' : '?view=calendar&code=') + p.code);
    assert.equal(await tab.app(), true);
    assert.equal(user(d), 'mine');
    assert.deepEqual(d.rows().map(r => r.id), [late.lr], '쓴 줄만 지운다');
    assert.ok(d.posts.length <= 2);
  }
});

test('두 탭이 함께 시작하면 각자 제 짝 값으로 끝난다. 다섯 번째를 시작하면 첫 줄이 없다', async () => {
  const d = device();
  const a = await d.press({ user: 'a' }), b = await d.press({ user: 'b' });
  assert.equal(await d.open(b.href).app(), true);
  assert.equal(user(d), 'b');
  assert.equal(await d.open(a.href).app(), true);
  assert.equal(user(d), 'a');
  const first = await d.press();
  for (let i = 0; i < 4; i++) await d.press();
  assert.equal(d.rows().length, 4);
  for (const row of d.rows()) assert.deepEqual(Object.keys(row).sort(), ['id', 't', 'v']);
  assert.equal(await d.open(first.href).app(), false);
});

test('뒤로 와서 다시 누르기, 취소 뒤 다시 누르기, 다른 계정으로 바꾸기', async () => {
  const d = device();
  d.storage.set(SESSION, stored('first'));
  const p = await d.press();
  const again = await p.go('second');
  const denied = d.open(ROOT + `?error=access_denied&error_code=x&error_description=synthetic-private&lr=${p.lr}#error=access_denied&error_description=synthetic-private&sb=`);
  await denied.app();
  assert.equal(denied.location.href, ROOT);
  assert.equal(user(d), 'first');
  const back = d.open(again.href);
  assert.equal(await back.app(), true);
  assert.deepEqual(back.writes, ['second']);
});

test('코드 내기가 실패하면 저장하지 않고 그 줄을 지우며, 오류 원문을 싣지 않는다. 다시 누르면 된다', async () => {
  for (const mode of [400, 500, 'throw']) {
    const d = device();
    const p = await d.press();
    d.net.mode = mode;
    const tab = d.open(p.href);
    assert.equal(await tab.app(), false);
    assert.equal(d.posts.length, 1);
    assert.equal(user(d), null);
    assert.deepEqual(d.rows(), []);
    assert.doesNotMatch(d.printed.join() + tab.elements['#authStatus'].textContent, /synthetic-private/);
    d.net.mode = 'ok';
    assert.equal(await d.open((await d.press()).href).app(), true);
  }
});

test('짝 값의 지문은 RFC 7636 시험값과 같다', async () => {
  const d = device();
  const v = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const tab = d.open(ROOT, { random: [...Buffer.from(v, 'base64url')] });
  await tab.run('runtime');
  const { id, challenge } = await tab.rt.login.begin();
  assert.equal(d.rows()[0].v, v);
  assert.equal(challenge, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  assert.match(id, /^[A-Za-z0-9_-]{22}$/);
});

test('세션 확인(ensure)은 돌아온 로그인 처리가 끝난 뒤에 답한다', async () => {
  const d = device();
  const p = await d.press();
  let release; d.net.gate = new Promise(resolve => { release = resolve; });
  const tab = d.open(p.href);
  await tab.run('runtime');
  assert.equal(tab.location.href, ROOT + '?view=calendar', '주소는 바로 지운다');
  let answer = null;
  const asked = tab.rt.session.ensure().then(v => { answer = v; });
  await settle();
  assert.equal(answer, null);
  release(); await asked;
  assert.equal(answer, true);
});

test('다른 칸과 다른 # 값은 건드리지 않는다', async () => {
  for (const [from, to] of [
    ['?view=diary#onedrive_code=c&onedrive_state=s', '?view=diary#onedrive_code=c&onedrive_state=s'],
    ['?view=diary#onedrive_code=c&access_token=x&refresh_token=y', '?view=diary#onedrive_code=c'],
    ['?google=finish&reason=ticket', '?google=finish&reason=ticket'],
    ['?google=error&reason=x%20y#top', '?google=error&reason=x%20y#top'],
    [`?view=home&code=${CODE}&lr=${LR}#top`, '?view=home#top'],
  ]) {
    const tab = device().open(ROOT + from);
    await tab.app();
    assert.equal(tab.location.href, ROOT + to);
  }
});

test('허락 화면·저장 창으로도 돌아온다: 원래 주소의 칸이 남고 로그인된다', async () => {
  for (const path of ['oauth-consent/?authorization_id=a1', 'save/?u=https%3A%2F%2Fexample.org%2F%3Fcode%3D1&t=%EA%B8%80+%ED%95%98%EB%82%98', '?view=tasks']) {
    const d = device();
    const p = await d.press({ ret: ROOT + path });
    const tab = d.open(p.href);
    await tab.run('runtime'); await tab.run('bootstrap');
    assert.equal(await tab.rt.session.ensure(), true);
    assert.deepEqual([...tab.location.searchParams].sort(), [...new URL(ROOT + path).searchParams].sort());
    assert.equal(tab.location.pathname, new URL(ROOT + path).pathname);
  }
});

test('폰 앱 안 화면: 앱으로 돌려보내는 페이지를 거쳐 앱의 두 칸으로 돌아온 코드를 받는다', async () => {
  for (const [ua, native] of [['Android wv KPTUAndroid/0.5.17', 'android'], ['Android wv KPTUAndroid/0.5.62 WorkOnPlay', 'android-play']]) {
    const d = device();
    const p = await d.press({ ua });
    assert.equal(p.back.origin + p.back.pathname, ROOT + 'native-callback.html');
    assert.equal(p.back.searchParams.get('native'), native);
    const back = d.open(`${ROOT}?handoff=${p.code}&reason=${p.lr}`, { ua });
    assert.equal(await back.app(), true);
    assert.equal(user(d), 'mine');
    assert.equal(back.location.href, ROOT);
  }
});

test('로그아웃하면 기다리는 줄도 지운다. 세션이 없는 다른 탭의 늦은 정리는 하고 있는 로그인을 지우지 않는다', async () => {
  const d = device();
  d.storage.set(SESSION, stored('mine'));
  const old = d.open(ROOT); await old.run('runtime');
  await d.press();
  old.rt.session.write(null);
  assert.equal(d.storage.has(PENDING), false);
  const p = await d.press();
  old.rt.session.write(null);
  assert.equal(await d.open(p.href).app(), true);
});

test('짝 값을 남기지 못하면 떠나지 않고 화면에 알리며, 버튼은 다시 눌린다', async () => {
  const d = device();
  d.block();
  const { tab } = await d.press();
  assert.deepEqual(tab.went, []);
  assert.match(tab.elements['#authStatus'].textContent, /로그인을 시작하지 못했어요/);
  assert.equal(tab.elements['#googleLoginBtn'].disabled, false);
});

test('모양이 깨진 저장값은 기다리는 줄로 치지 않는다', async () => {
  for (const bad of ['{', 'null', '{}', '[1,null]', `[{"id":"${LR}","t":${Date.now()}}]`]) {
    const d = device();
    d.storage.set(PENDING, bad);
    await d.open(ROOT + `?code=${CODE}&lr=${LR}`).app();
    assert.equal(d.posts.length, 0, bad);
  }
});
