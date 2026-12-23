import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const bridge = readFileSync(new URL('../../app/native-auth-bridge.js', import.meta.url), 'utf8');
const client = readFileSync(new URL('../../app/auth-handoff-client.js', import.meta.url), 'utf8');
const calendar = readFileSync(new URL('../../app/calendar-return-bridge.js', import.meta.url), 'utf8');
function browser(url, fetch) {
  const location = new URL(url);
  const elements = Object.fromEntries(['#handoffStatus', '#backToApp', '#authStatus'].map(k => [k, { style: {}, textContent: '', removeAttribute(name) { delete this[name]; } }]));
  const storage = new Map();
  let requests = 0, pending = false;
  const ctx = vm.createContext({ location, URL, URLSearchParams,
    history: { replaceState: (_, __, path) => { location.href = new URL(path, location).href; } },
    document: { documentElement: { innerHTML: '' }, querySelector: q => elements[q] },
    localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
    fetch: async (...args) => { requests++; return fetch(location, ...args); },
    // The handoff client stores the session only through the runtime session store (runtime-client.js owns the storage key).
    setTimeout: fn => fn(), window: { KPTURuntime: { session: { write: v => { storage.set('session', JSON.stringify(v)); return v; } }, login: { begin: () => { pending = true; }, take: () => { const was = pending; pending = false; return was; } } } }, console
  });
  return { ctx, elements, storage, location, requests: () => requests };
}
const json = (data, ok = true) => ({ ok, json: async () => data });
const callback = 'https://desk.bokdoong.com/work/app/native-callback.html?native=android';

test('native seal failure erases OAuth URL before network and never exposes raw fallback', async () => {
  for (const suffix of ['#access_token=synthetic-access&refresh_token=synthetic-refresh&provider_token=synthetic-provider', '&access_token=synthetic-access&refresh_token=synthetic-refresh']) {
    for (const mode of ['error', 'throw', 'malformed']) {
      const b = browser(callback + suffix, async location => {
        assert.doesNotMatch(location.href, /synthetic-|access_token|refresh_token|provider_token/);
        if (mode === 'throw') throw new Error('synthetic-private');
        return mode === 'error' ? json({ error: 'synthetic-private' }, false) : json({});
      });
      vm.runInContext(bridge, b.ctx);
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(b.requests(), 1);
      assert.doesNotMatch(b.location.href, /synthetic-|access_token|refresh_token/);
      assert.equal(b.elements['#backToApp'].href, undefined);
      assert.doesNotMatch(b.elements['#handoffStatus'].textContent, /synthetic-private/);
      assert.match(b.elements['#handoffStatus'].textContent, /새.*로그인/);
    }
  }
});

test('native success emits only opaque handoff through the existing Android query contract', async () => {
  for (const platform of ['android', 'android-play']) {
    const b = browser(callback.replace('native=android', 'native=' + platform) + '#access_token=synthetic-access&refresh_token=synthetic-refresh', async location => {
      assert.doesNotMatch(location.href, /synthetic-/);
      return json({ token: 'opaque-sealed-handoff' });
    });
    vm.runInContext(bridge, b.ctx);
    await new Promise(resolve => setImmediate(resolve));
    assert.match(b.elements['#backToApp'].href, /auth\?handoff=opaque-sealed-handoff/);
    assert.doesNotMatch(b.elements['#backToApp'].href, /payload|access_token|refresh_token|synthetic-/);
  }
});

test('쓰지 않는 옛 윈도우 앱 표시로는 앱을 열지 않는다', async () => {
  const b = browser(callback.replace('native=android', 'native=windows') + '#access_token=synthetic-access&refresh_token=synthetic-refresh', () => { throw new Error('unexpected network'); });
  vm.runInContext(bridge, b.ctx);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(b.requests(), 0);
  assert.equal(b.elements['#backToApp'].href, undefined);
  assert.equal(b.ctx.window.__KPTU_NATIVE_BRIDGE__, undefined);
  assert.doesNotMatch(bridge, /'kptuwork:/);
});

test('native malformed or denied OAuth callback is scrubbed without launching app', async () => {
  const b = browser(callback + '#error=access_denied&error_description=synthetic-private&access_token=synthetic-access', () => { throw new Error('unexpected network'); });
  vm.runInContext(bridge, b.ctx);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(b.requests(), 0);
  assert.equal(b.elements['#backToApp'].href, undefined);
  assert.doesNotMatch(b.location.href, /synthetic-|error_description/);
});

test('consume removes handoff before request; failed consume cannot replay on reload or import', async () => {
  for (const outcome of ['error', 'throw', 'malformed']) {
    const b = browser('https://desk.bokdoong.com/work/app/?handoff=opaque&keep=1#access_token=synthetic-access&refresh_token=synthetic-refresh', async location => {
      assert.doesNotMatch(location.href, /handoff|synthetic-/);
      if (outcome === 'throw') throw new Error('synthetic-private');
      return outcome === 'error' ? json({ error: 'synthetic-private' }, false) : json({});
    });
    b.ctx.window.KPTURuntime.login.begin();
    await vm.runInContext('(async()=>{' + client + '})()', b.ctx);
    await vm.runInContext('(async()=>{' + client + '})()', b.ctx);
    assert.equal(b.requests(), 1);
    assert.equal(b.storage.size, 0);
    assert.equal(b.location.search, '?keep=1');
    assert.doesNotMatch(b.elements['#authStatus'].textContent, /synthetic-/);
    assert.match(b.elements['#authStatus'].textContent, /새.*로그인/);
  }
});

test('successful consume stores session once and leaves ordinary desktop OAuth untouched', async () => {
  const b = browser('https://desk.bokdoong.com/work/app/?handoff=opaque', async location => {
    assert.equal(location.search, '');
    return json({ session: { access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', expires_in: 3600, user: { id: 'synthetic-user' } } });
  });
  b.ctx.window.KPTURuntime.login.begin();
  await vm.runInContext('(async()=>{' + client + '})()', b.ctx);
  assert.equal(b.storage.size, 1);
  assert.equal(b.requests(), 1);
  const desktop = browser('https://desk.bokdoong.com/work/app/#access_token=synthetic-access&refresh_token=synthetic-refresh', () => { throw new Error('unexpected network'); });
  vm.runInContext(bridge, desktop.ctx);
  await vm.runInContext('(async()=>{' + client + '})()', desktop.ctx);
  assert.match(desktop.location.hash, /access_token/);
  assert.equal(desktop.requests(), 0);
});

test('native login bridge leaves Google Calendar returns and ordinary native app visits untouched', () => {
  for (const query of ['?google=connected&native=android', '?google=error&native=android', '?native=android', '?google=connected&native=windows']) {
    const b = browser('https://desk.bokdoong.com/work/app/' + query, () => { throw new Error('unexpected network'); });
    b.ctx.document.documentElement.innerHTML = 'calendar-owned-content';
    vm.runInContext(bridge, b.ctx);
    assert.equal(b.ctx.window.__KPTU_NATIVE_BRIDGE__, undefined);
    assert.equal(b.ctx.document.documentElement.innerHTML, 'calendar-owned-content');
    assert.equal(b.requests(), 0);
  }
});

test('Calendar return has one DOM owner regardless of bridge import ordering or Android UA', () => {
  for (const app of [false, true]) for (const order of [[calendar, bridge], [bridge, calendar]]) {
    const b = browser('https://desk.bokdoong.com/work/app/?google=connected&native=android', () => { throw new Error('unexpected network'); });
    b.ctx.navigator = { userAgent: app ? 'KPTUAndroid/0.1.13' : 'Chrome' };
    b.ctx.setTimeout = () => {};
    b.elements['#openKptuApp'] = {};
    for (const source of order) vm.runInContext('(()=>{' + source + '})()', b.ctx);
    assert.equal(b.ctx.window.__KPTU_NATIVE_BRIDGE__, undefined);
    if (app) assert.equal(b.ctx.window.__KPTU_CALENDAR_BRIDGE__, undefined);
    else {
      assert.equal(b.ctx.window.__KPTU_CALENDAR_BRIDGE__, true);
      assert.match(b.ctx.document.documentElement.innerHTML, /Google Calendar/);
      assert.equal(b.elements['#openKptuApp'].href, 'kptuwork://auth?google=connected');
    }
  }
});

test('Calendar return with a finish ticket goes to the app that started it, and leaves the address first', () => {
  const ticket = 'T'.repeat(200) + '-_9';
  for (const [query, reason] of [['?view=calendar&google=error&reason=not_finished&native=android', ticket], ['?view=library&google=error&reason=drive.not_finished&native=android', 'drive.' + ticket]]) {
    const run = userAgent => {
      const b = browser('https://desk.bokdoong.com/work/app/' + query + '#gfin=' + ticket, () => { throw new Error('unexpected network'); });
      b.ctx.navigator = { userAgent };
      b.ctx.setTimeout = () => {};
      b.elements['#openKptuApp'] = {};
      vm.runInContext('(()=>{' + calendar + '})()', b.ctx);
      return b;
    };
    const b = run('Chrome');
    assert.equal(b.ctx.window.__KPTU_CALENDAR_BRIDGE__, true);
    assert.equal(b.elements['#openKptuApp'].href, 'kptuwork://auth?google=finish&reason=' + reason);
    assert.equal(b.location.href, 'https://desk.bokdoong.com/work/app/');
    assert.match(b.ctx.document.documentElement.innerHTML, /앱으로 돌아가 연결을 마무리합니다/);
    assert.ok(!b.ctx.document.documentElement.innerHTML.includes(ticket));
    // 폰 앱 안에서는 다리가 돌지 않는다(그 화면이 마무리한다).
    const app = run('KPTUAndroid/0.5.62');
    assert.equal(app.ctx.window.__KPTU_CALENDAR_BRIDGE__, undefined);
    assert.ok(app.location.href.includes(ticket));
  }
  // 드라이브 실패도 앱으로 돌아간다.
  const f = browser('https://desk.bokdoong.com/work/app/?view=library&google=error&reason=drive.invalid_state&native=android', () => {});
  f.ctx.navigator = { userAgent: 'Chrome' }; f.ctx.setTimeout = () => {}; f.elements['#openKptuApp'] = {};
  vm.runInContext('(()=>{' + calendar + '})()', f.ctx);
  assert.equal(f.elements['#openKptuApp'].href, 'kptuwork://auth?google=error&reason=drive.invalid_state');
});
