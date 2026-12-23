// 로그인에서 돌아온 값은 이 브라우저(또는 폰 앱 안 화면)가 시작한 로그인일 때만 받는다.
// 진짜 runtime-client.js·auth-bootstrap.js·auth-handoff-client.js·login.js를 VM에서 돌린다. 저장소는 지어낸 것 하나를 여러 '탭'이 함께 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../../app/' + path, import.meta.url), 'utf8');
const SRC = { runtime: read('runtime-client.js'), bootstrap: read('auth-bootstrap.js'), handoff: read('auth-handoff-client.js'), service: read('auth-service.js'), nativeReturn: read('login/native-google-return.js'), login: read('login/login.js') };
const SESSION = 'kptu_collab_session_v1', PENDING = 'kptu_login_pending_v1';
const ROOT = 'https://desk.bokdoong.com/work/app/';
const jwt = sub => ['e30', Buffer.from(JSON.stringify({ sub })).toString('base64url'), 'sig'].join('.');
const hash = (sub = 'mine') => `#access_token=${jwt(sub)}&refresh_token=synthetic-refresh-${sub}&expires_in=3600`;
const stored = sub => JSON.stringify({ access_token: jwt(sub), refresh_token: 'kept', expires_at: 4e9, user: { id: sub } });

/** 한 기기(저장소·시계 하나). open()은 새 탭 하나를 연다. */
function device() {
  const storage = new Map(), clock = { now: Date.now() };
  let writable = true;
  const FakeDate = class extends Date { static now() { return clock.now; } };
  function open(url, { answer = () => ({ session: { access_token: jwt('mine'), refresh_token: 'r', expires_in: 3600, user: { id: 'mine' } } }), ok = true, ua = 'Chrome' } = {}) {
    const location = new URL(url), requests = [], went = [], writes = [];
    const elements = { '#authStatus': { textContent: '' }, '#googleLoginBtn': {} };
    const window = { addEventListener() {}, dispatchEvent: e => writes.push(e.detail?.session?.user?.id || null) };
    const fetch = async (u, init) => { requests.push({ url: String(u), href: location.href, body: init?.body }); return { ok, status: ok ? 200 : 401, json: async () => answer() }; };
    window.fetch = fetch;
    const page = { get href() { return location.href; }, set href(v) { went.push(v); }, get hash() { return location.hash; }, get search() { return location.search; }, get pathname() { return location.pathname; }, get origin() { return location.origin; }, replace: v => went.push(v) };
    const ctx = vm.createContext({ window, location: page, URL, URLSearchParams, fetch, console, setTimeout, clearTimeout, performance, AbortController, FormData, Response, atob, btoa, crypto: webcrypto, Date: FakeDate,
      navigator: { userAgent: ua }, CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
      history: { replaceState: (_, __, path) => { location.href = new URL(path, location).href; } }, document: { querySelector: q => elements[q] || null },
      localStorage: { getItem: k => storage.get(k) ?? null, removeItem: k => storage.delete(k), key: i => [...storage.keys()][i], get length() { return storage.size; },
        setItem: (k, v) => { if (!writable) throw new Error('blocked'); storage.set(k, v); } } });
    const run = name => vm.runInContext(`(async()=>{${SRC[name]}\n})()`, ctx);
    return { run, location, requests, went, writes, elements, get rt() { return window.KPTURuntime; }, app: async () => { for (const n of ['runtime', 'handoff', 'bootstrap']) await run(n); } };
  }
  /** 로그인 화면을 열고 버튼을 누른다. */
  async function press(opts) {
    const tab = open(ROOT + 'login/?again=1&return=' + encodeURIComponent(ROOT + '?view=calendar'), opts);
    for (const n of ['runtime', 'bootstrap', 'service', 'nativeReturn', 'login']) await tab.run(n);
    tab.elements['#googleLoginBtn'].onclick();
    return tab;
  }
  return { storage, clock, open, press, rows: () => JSON.parse(storage.get(PENDING) || '[]'), block: () => { writable = false; } };
}
const user = d => JSON.parse(d.storage.get(SESSION) || 'null')?.user?.id ?? null;

for (const [name, suffix] of [['handoff', '?handoff=opaque&view=home'], ['주소 # 뒤', '?view=home' + hash('other')]]) {
  test(`시작하지 않은 로그인 값은 무시하고 주소에서 지운다 — ${name}`, async () => {
    for (const before of [null, stored('mine')]) {
      const d = device();
      if (before) d.storage.set(SESSION, before);
      const tab = d.open(ROOT + suffix);
      await tab.app();
      assert.equal(tab.requests.length, 0);
      assert.deepEqual(tab.writes, []);
      assert.equal(d.storage.get(SESSION) ?? null, before, '있던 로그인 그대로');
      assert.equal(tab.location.href, ROOT + '?view=home');
      assert.equal(tab.elements['#authStatus'].textContent, '');
    }
  });

  test(`버튼을 누른 로그인은 받는다, 같은 값은 한 번만 — ${name}`, async () => {
    const d = device();
    const url = ROOT + suffix.replace(hash('other'), hash('mine'));
    await d.press();
    const tab = d.open(url);
    await tab.app();
    assert.equal(user(d), 'mine');
    assert.equal(tab.requests.length, name === 'handoff' ? 1 : 0);
    assert.equal(tab.writes.length, 1);
    assert.equal(tab.location.href, ROOT + '?view=home');
    assert.deepEqual(d.rows(), []);
    const again = d.open(url);
    await again.app();
    assert.equal(again.requests.length + again.writes.length, 0);
    assert.equal(again.location.href, ROOT + '?view=home');
  });
}

test('돌아온 값을 읽거나 요청하기 전에 주소부터 지운다', async () => {
  const d = device();
  await d.press();
  const tab = d.open(ROOT + '?handoff=opaque' + hash());
  await tab.app();
  assert.equal(tab.requests[0].href, ROOT);
  assert.deepEqual(JSON.parse(tab.requests[0].body), { action: 'consume', token: 'opaque' });
});

test('로그인 화면·허락 화면·저장 창(runtime → bootstrap)도 같은 규칙이고 원래 주소의 ?뒤는 남는다', async () => {
  for (const path of ['login/?return=x', 'oauth-consent/?authorization_id=a1', 'save/?u=https%3A%2F%2Fexample.org']) {
    const d = device();
    const off = d.open(ROOT + path + hash());
    await off.run('runtime'); await off.run('bootstrap');
    assert.equal(user(d), null);
    assert.equal(off.location.href, ROOT + path);
    await d.press();
    const on = d.open(ROOT + path + hash());
    await on.run('runtime'); await on.run('bootstrap');
    assert.equal(user(d), 'mine');
    assert.equal(on.location.href, ROOT + path);
  }
});

test('표시는 10분, 최대 네 줄, 번호는 서로 다르고 내용은 번호와 시각뿐', async () => {
  const d = device();
  const tab = d.open(ROOT); await tab.run('runtime');
  const ids = Array.from({ length: 5 }, () => tab.rt.login.begin().id);
  assert.equal(new Set(ids).size, 5);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{22}$/);
  assert.deepEqual(d.rows().map(r => r.id), ids.slice(1));
  for (const row of d.rows()) assert.deepEqual(Object.keys(row).sort(), ['id', 't']);
  d.clock.now += 10 * 60 * 1000;
  assert.equal(tab.rt.login.take(), true);
  assert.equal(tab.rt.login.take(), false);
  await d.press();
  d.clock.now += 10 * 60 * 1000 + 1000;
  const late = d.open(ROOT + hash()); await late.app();
  assert.equal(user(d), null);
  // 지난 줄은 새로 시작할 때 버린다. 모양이 깨진 값도 표시로 치지 않는다.
  tab.rt.login.begin(); d.clock.now += 11 * 60 * 1000; tab.rt.login.begin();
  assert.equal(d.rows().length, 1);
  for (const bad of ['{', 'null', '{}', '[1,null]', '[{"id":"x"}]', '[{"t":' + d.clock.now + '}]']) { d.storage.set(PENDING, bad); assert.equal(tab.rt.login.take(), false, bad); }
});

test('로그아웃하면 표시도 지운다. 세션이 없는 다른 탭의 늦은 정리는 하고 있는 로그인을 지우지 않는다', async () => {
  const d = device();
  d.storage.set(SESSION, stored('mine'));
  const old = d.open(ROOT); await old.run('runtime');
  await d.press();
  old.rt.session.write(null);
  assert.equal(d.storage.has(PENDING), false);
  await d.press();
  old.rt.session.write(null);
  const back = d.open(ROOT + hash()); await back.app();
  assert.equal(user(d), 'mine');
});

test('두 탭에서 함께 시작하면 먼저 돌아온 로그인으로 두 탭 모두 이어진다', async () => {
  const d = device();
  await d.press(); await d.press();
  const a = d.open(ROOT + hash()); await a.app();
  const b = d.open(ROOT + '?view=calendar' + hash()); await b.app();
  assert.equal(user(d), 'mine');
  assert.equal(await b.rt.session.ensure(), true);
  assert.equal(b.location.href, ROOT + '?view=calendar');
});

test('뒤로 와서 다시 누르기, 취소 뒤 다시 누르기, 다른 계정으로 바꾸기', async () => {
  const d = device();
  d.storage.set(SESSION, stored('first'));
  const page = await d.press();
  page.elements['#googleLoginBtn'].onclick();
  const denied = d.open(ROOT + '#error=access_denied'); await denied.app();
  assert.equal(user(d), 'first');
  await d.press();
  const back = d.open(ROOT + hash('second')); await back.app();
  assert.equal(user(d), 'second');
  assert.deepEqual(back.writes, ['second']);
});

test('폰 앱 안 화면: 버튼 → 바깥 브라우저 → 앱 화면으로 돌아온 handoff를 받는다', async () => {
  for (const [ua, native] of [['Android wv KPTUAndroid/0.5.17', 'android'], ['Android wv KPTUAndroid/0.5.62 WorkOnPlay', 'android-play']]) {
    const d = device();
    const page = await d.press({ ua });
    assert.equal(new URL(page.went[0]).searchParams.get('redirect_to'), `${ROOT}native-callback.html?native=${native}`);
    const back = d.open(ROOT + '?handoff=opaque', { ua }); await back.app();
    assert.equal(user(d), 'mine');
  }
});

test('표시를 남기지 못하면 떠나지 않고 화면에 알린다', async () => {
  const d = device();
  d.block();
  const page = await d.press();
  assert.deepEqual(page.went, []);
  assert.match(page.elements['#authStatus'].textContent, /로그인을 시작하지 못했어요/);
  assert.equal(page.elements['#authStatus'].className, 'status error');
});
