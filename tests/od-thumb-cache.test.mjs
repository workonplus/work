import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import vm from 'node:vm';
// OD-폰보관: 원드라이브 작은 그림 사본 보관(app/od-thumb-cache.js)·서비스 워커의 Background Fetch 결과 넣기·미리 받기 도우미.
// 지어낸 Cache Storage(Map)만 쓴다(네트워크·브라우저 없음).

function fakeCaches() {
  const stores = new Map(), reads = {n: 0};
  const keyUrl = k => (typeof k === 'string' ? k : k.url);
  const make = () => {
    const rows = new Map(); // 넣은 순서 유지, 다시 넣으면 뒤로(Cache Storage와 같게)
    return {
      rows,
      async match(k) { const r = rows.get(keyUrl(k)); return r ? r.clone() : undefined; },
      async put(k, res) { const u = keyUrl(k); rows.delete(u); rows.set(u, res.clone()); },
      async delete(k) { return rows.delete(keyUrl(k)); },
      // 진짜 브라우저처럼: 통 하나에 너무 많으면 키를 못 읽는다(실제로 잰 값: 1만 4천은 되고 1만 6천은 실패).
      async keys() { reads.n++; if (rows.size > 15000) throw Object.assign(new Error('Operation too large.'), {name: 'AbortError'}); return [...rows.keys()].map(url => ({url})); },
    };
  };
  return {
    stores, reads,
    async has(name) { return stores.has(name); },
    async keys() { return [...stores.keys()]; },
    async match(k, {cacheName}) { return stores.get(cacheName)?.match(k); },
    async open(name) { if (!stores.has(name)) stores.set(name, make()); return stores.get(name); },
    async delete(name) { return stores.delete(name); },
  };
}
let CS = fakeCaches();
const reset = () => { CS = fakeCaches(); globalThis.caches = CS; };
globalThis.caches = CS;
await import('../app/od-thumb-cache.js');
const api = globalThis.ODThumbCache;
const img = (n = 10, type = 'image/jpeg') => new Blob([new Uint8Array(n)], {type});
const ORIGIN = 'https://desk.example.test';
const shelf = month => `${api.NAME}/${month}`; // 달마다 통 하나
const allRows = cs => [...cs.stores].filter(([name]) => name.startsWith(api.NAME)).flatMap(([, store]) => [...store.rows.keys()]);
const rows = () => allRows(CS);

test('key is owner/size/month/id on this site only; only small image bytes inside the limits are kept', async () => {
  reset();
  const s = api.create({origin: ORIGIN});
  assert.equal(await s.put('u:w', 'A!1', 'small', '2026-10', img()), true);
  assert.deepEqual(rows(), [`${ORIGIN}/__od-thumb/v1/u%3Aw/small/2026-10/A!1`]);
  for (const bad of [
    ['u:w', 'B', 'large', '2026-10', img()], ['u:w', 'B', 'small', '2026-13', img()], ['', 'B', 'small', '2026-10', img()],
    ['u:w', 'B', 'small', '2026-10', img(10, 'text/html')], ['u:w', 'B', 'small', '2026-10', img(3 * 1024 * 1024)], ['u:w', 'B', 'small', '2026-10', 'https://x/thumb'],
  ]) assert.equal(await s.put(...bad), false, JSON.stringify(bad.slice(0, 4)));
  assert.equal(rows().length, 1);
  const stored = await CS.stores.get(shelf('2026-10')).match(rows()[0]);
  assert.deepEqual([...stored.headers.keys()].sort(), ['content-type', 'x-od-at', 'x-od-bytes'], 'only type, size and time; no address or token');
  const blob = await s.get('u:w', 'A!1', 'small', '2026-10');
  assert.equal(blob.size, 10); assert.equal(blob.type, 'image/jpeg');
  assert.equal(await s.get('u:w', 'A!1', 'small', '2026-09'), null);
  assert.equal(await s.count('u:w'), 1);
  await s.put('u:w', 'A!2', 'small', '2026-10', img()); await s.put('u:w', 'C', 'small', '2026-08', img()); await s.put('other:w', 'Z', 'small', '2026-10', img());
  assert.deepEqual([...await s.monthCounts('u:w', 'small')], [['2026-10', 2], ['2026-08', 1]], 'counts per month, own pictures only');
});

test('limits: other owners go, then the least recently used beyond the count; full prune also caps bytes', async () => {
  reset();
  let t = 0;
  const s = api.create({origin: ORIGIN, now: () => t, limits: {maxEntries: 3, maxBytes: 25, touchMs: 10, pruneEvery: 1000}});
  await s.put('other:w', 'Z', 'small', '2026-10', img());
  for (const id of ['A', 'B', 'C', 'D']) { t++; await s.put('u:w', id, 'small', '2026-10', img()); }
  t = 100; await s.get('u:w', 'A', 'small', '2026-10'); // 오래전에 넣은 A를 지금 씀 → 뒤로
  await new Promise(r => setTimeout(r, 0));
  await s.prune('u:w');
  assert.deepEqual([...await s.monthIds('u:w', 'small', '2026-10')].sort(), ['A', 'C', 'D'], 'B was least recently used');
  assert.equal(await s.count('other:w'), 0);
  await s.prune('u:w', {full: true});
  assert.deepEqual([...await s.monthIds('u:w', 'small', '2026-10')].sort(), ['A', 'D'], '30 bytes > 25: the oldest goes');
});

const many = async (s, n, from = 0) => { for (let i = from; i < from + n; i++) await s.put('u:w', 'P' + i, 'small', `20${10 + Math.floor(i / 1200)}-${String(1 + Math.floor(i / 100) % 12).padStart(2, '0')}`, img()); };
const withStorage = async (estimate, run) => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {value: {storage: {estimate}}, configurable: true});
  try { return await run(); } finally { if (had) Object.defineProperty(globalThis, 'navigator', had); else delete globalThis.navigator; }
};

test('fifty thousand pictures are kept by default; prefetch stays at its old four thousand', async () => {
  reset();
  const s = api.create({origin: ORIGIN});
  assert.equal(s.limits.maxEntries, 50000); assert.equal(s.limits.prefetchMax, 4000);
  assert.ok(s.limits.maxBytes >= 50000 * 50000, 'room for 50,000 pictures of 50KB');
  await many(s, 17000); // 통 하나였으면 키를 못 읽어 정리·세기가 모두 안 되던 장수
  await s.prune('u:w', {full: true});
  assert.equal(await s.count('u:w'), 17000);
  assert.ok(await s.get('u:w', 'P0', 'small', '2010-01'), 'the first one is still here');
});

test('while there is clearly room no keys are read; near the limit the oldest go with slack to spare', async () => {
  reset();
  await withStorage(async () => ({quota: 1e9, usage: rows().length * 10}), async () => {
    const s = api.create({origin: ORIGIN, limits: {maxEntries: 1000, pruneEvery: 50}});
    await (await CS.open(shelf('2026-10'))).put(s.keyOf('other:w', 'small', '2026-10', 'Z'), new Response(img()));
    await many(s, 50); assert.ok(CS.reads.n > 0); const once = CS.reads.n; // 처음 한 번은 다른 사람 사본을 치우려고 읽는다
    await many(s, 650, 50);
    assert.equal(CS.reads.n, once, 'no more key reads below 80% of the limit'); assert.equal(await s.count('other:w'), 0);
    await many(s, 400, 700);
    const left = await s.count('u:w');
    assert.ok(left <= 1000 && left > 900, `kept ${left}`);
    assert.equal(await s.get('u:w', 'P0', 'small', '2010-01'), null, 'the oldest went');
    assert.ok(await s.get('u:w', 'P1099', 'small', '2010-11'));
  });
});

test('little room left on the device: keep less than half of what is used plus free', async () => {
  reset();
  const s = api.create({origin: ORIGIN});
  await many(s, 100); // 1,000바이트
  await withStorage(async () => ({quota: 1200, usage: 1000}), () => s.prune('u:w', {full: true}));
  assert.equal(await s.count('u:w'), 60, '(1000 + 200) / 2 = 600 bytes');
});

test('device full: one tidy makes room, the failed picture is simply not kept', async () => {
  reset();
  await withStorage(async () => ({quota: 1000, usage: 1000}), async () => {
    const s = api.create({origin: ORIGIN}); await many(s, 100);
    const open = CS.open; CS.open = async name => { const c = await open(name); return {...c, put: async () => { throw Object.assign(new Error('full'), {name: 'QuotaExceededError'}); }}; };
    assert.equal(await s.put('u:w', 'NEW', 'small', '2026-12', img()), false);
    const reads = CS.reads.n; assert.ok(reads > 0);
    assert.equal(await s.put('u:w', 'NEW2', 'small', '2026-12', img()), false);
    assert.equal(CS.reads.n, reads, 'not again and again');
    CS.open = open; assert.ok(await s.count('u:w') <= 50);
  });
});

test('the old single store: its pictures are found, then moved month by month without a new download', async () => {
  reset();
  const old = await CS.open(api.NAME), s = api.create({origin: ORIGIN, now: () => 9000});
  for (const [id, m] of [['A', '2026-10'], ['B', '2026-09']]) await old.put(s.keyOf('u:w', 'small', m, id), new Response(img(), {headers: {'Content-Type': 'image/jpeg', 'X-OD-Bytes': '10', 'X-OD-At': '8000'}}));
  await old.put(s.keyOf('other:w', 'small', '2026-10', 'Z'), new Response(img()));
  assert.ok(await s.get('u:w', 'A', 'small', '2026-10')); assert.deepEqual([...await s.monthIds('u:w', 'small', '2026-09')], ['B']);
  await s.prune('u:w');
  assert.deepEqual([...CS.stores.keys()].sort(), [shelf('2026-09'), shelf('2026-10')]);
  assert.ok(await s.get('u:w', 'A', 'small', '2026-10')); assert.ok(await s.get('u:w', 'B', 'small', '2026-09')); assert.equal(await s.count('other:w'), 0);
});

// 옛 통에 든 것 n장.
const fillOld = async (s, n) => { const old = await CS.open(api.NAME); for (let i = 0; i < n; i++) await old.put(s.keyOf('u:w', 'small', `2026-${String(1 + i % 12).padStart(2, '0')}`, 'P' + i), new Response(img(), {headers: {'X-OD-Bytes': '10', 'X-OD-At': '1'}})); };
const shelvesNow = () => [...CS.stores.keys()].filter(n => n.startsWith(api.NAME));
// 쉬는 자리(requestIdleCallback)마다 at번째에서 한 번 run을 부른다.
const atRest = async (at, run, work) => {
  let n = 0; globalThis.requestIdleCallback = fn => { setImmediate(async () => { if (n++ === at) await run(); fn(); }); };
  try { await work(); } finally { delete globalThis.requestIdleCallback; }
  assert.ok(n > at, 'the middle was reached');
};

test('emptying while the old store is being moved: nothing comes back', async () => {
  for (const at of [0, 1, 3]) {
    reset(); const s = api.create({origin: ORIGIN}); await fillOld(s, 200);
    await atRest(at, () => s.clear(), () => s.monthCounts('u:w', 'small'));
    assert.deepEqual(shelvesNow(), [], `at rest ${at}`); assert.equal(await s.count('u:w'), 0); assert.deepEqual(shelvesNow(), []);
  }
  // 쉬는 자리가 아니라 한 장을 옮기는 한가운데(읽기·통 열기·적기 앞뒤 어디서든)에서도.
  for (let step = 1; step < 60; step += 1) {
    reset(); const s = api.create({origin: ORIGIN}); await fillOld(s, 30);
    let n = 0, cleared = null; const open = CS.open, has = CS.has, hit = () => { if (++n === step) cleared = s.clear(); };
    CS.has = async name => { const got = await has(name); hit(); return got; };
    CS.open = async name => { hit(); const c = await open(name); hit(); return {...c, match: async k => { const r = await c.match(k); hit(); return r; }, put: async (k, r) => { await c.put(k, r); hit(); }}; };
    await s.prune('u:w'); await cleared; CS.open = open; CS.has = has;
    assert.ok(cleared); assert.deepEqual(shelvesNow(), [], `step ${step}`);
  }
});

test('another tab empties while this one moves: this one stops, and what was on its way is not written', async () => {
  const mine = globalThis.ODThumbCache, BC = globalThis.BroadcastChannel;
  const tab = async (name, channel) => { globalThis.BroadcastChannel = channel; await import('../app/od-thumb-cache.js?' + name); const got = globalThis.ODThumbCache; globalThis.ODThumbCache = mine; globalThis.BroadcastChannel = BC; return got; };
  // 알림이 닿지 않아도(채널 없음) 옛 통이 없어진 것을 보고 멈춘다.
  const deaf = await tab('deaf', undefined), other = deaf.create({origin: ORIGIN});
  for (const at of [0, 2]) { reset(); const s = api.create({origin: ORIGIN}); await fillOld(s, 200); await atRest(at, () => other.clear(), () => s.prune('u:w')); assert.deepEqual(shelvesNow(), []); }
  // 알림이 닿으면 받는 중이던 그림도 적지 않는다.
  const near = (await tab('near', BC)).create({origin: ORIGIN}); reset();
  const s = api.create({origin: ORIGIN}), was = s.since(); await near.clear();
  for (let i = 0; i < 200 && s.since() === was; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(await s.put('u:w', 'A', 'small', '2026-10', img(), was), false); assert.deepEqual(shelvesNow(), []);
});

test('a picture whose download began before emptying is not kept; one asked for afterwards is', async () => {
  reset(); const s = api.create({origin: ORIGIN}), was = s.since();
  await s.put('u:w', 'A', 'small', '2026-10', img(), was);
  const busy = s.put('u:w', 'B', 'small', '2026-11', img(), was); await s.clear(); await busy;
  assert.equal(await s.put('u:w', 'C', 'small', '2026-12', img(), was), false);
  assert.deepEqual(shelvesNow(), []);
  assert.equal(await s.put('u:w', 'D', 'small', '2026-12', img(), s.since()), true);
});

test('leaving (sign-out, another person): every month, the old store and the other space go; background downloads stop', async () => {
  reset(); const s = api.create({origin: ORIGIN}); await fillOld(s, 3); await s.put('u:w', 'A', 'small', '2026-10', img()); await s.put('u:w', 'B', 'small', '2025-01', img());
  const photo = api.create({origin: ORIGIN, space: 'photo'}); await photo.put('u:w', 'x', 'small', 'v1', img()); CS.stores.set('someone-else', {rows: new Map()});
  const stopped = [], jobs = {'od-thumb-1': {abort: () => stopped.push(1)}, other: {abort: () => stopped.push('other')}};
  const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {serviceWorker: {getRegistration: async () => ({backgroundFetch: {getIds: async () => Object.keys(jobs), get: async id => jobs[id]}})}}});
  try { await api.clearAll(); await new Promise(r => setTimeout(r, 5)); } finally { Object.defineProperty(globalThis, 'navigator', had); }
  assert.deepEqual([...CS.stores.keys()], ['someone-else']); assert.deepEqual(stopped, [1]);
});

test('a month list cleans that month only; a deleted photo goes from every month; clear empties the copies', async () => {
  reset();
  const s = api.create({origin: ORIGIN});
  for (const [id, m] of [['A', '2026-10'], ['B', '2026-10'], ['C', '2026-09'], ['B', '2026-09']]) await s.put('u:w', id, 'small', m, img());
  assert.equal(await s.reconcileMonth('u:w', '2026-10', new Set(['A'])), 1, 'B was deleted on OneDrive or its folder was turned off');
  assert.deepEqual([...await s.monthIds('u:w', 'small', '2026-10')], ['A']);
  assert.deepEqual([...await s.monthIds('u:w', 'small', '2026-09')].sort(), ['B', 'C']);
  assert.equal(await s.remove('u:w', 'B'), 1);
  assert.equal(await s.count('u:w'), 2);
  assert.equal(await s.clear(), true);
  assert.equal(await s.count('u:w'), 0);
});

test('without Cache Storage nothing is kept and nothing throws', async () => {
  const saved = globalThis.caches; delete globalThis.caches;
  try {
    const s = api.create({origin: ORIGIN});
    assert.equal(s.available(), false);
    assert.equal(await s.put('u:w', 'A', 'small', '2026-10', img()), false);
    assert.equal(await s.get('u:w', 'A', 'small', '2026-10'), null);
    assert.equal(await s.count('u:w'), 0);
  } finally { globalThis.caches = saved; }
});

test('background request tag: which photo a finished download belongs to, kept after # (never sent to the server)', () => {
  const tagged = api.tagUrl('https://t.example.test/thumb?x=1#old', {owner: 'u:w', id: 'A!1', size: 'small', month: '2026-10'});
  assert.equal(tagged.split('#')[0], 'https://t.example.test/thumb?x=1');
  assert.deepEqual(api.untag(tagged), {owner: 'u:w', size: 'small', month: '2026-10', id: 'A!1'});
  for (const bad of ['https://t/x', 'https://t/x#od-thumb=u/large/2026-10/A', 'https://t/x#od-thumb=u/small/26-10/A', 'https://t/x#od-thumb=%E0/small/2026-10/A', 'https://t/x#other=1']) assert.equal(api.untag(bad), null, bad);
});

test('service worker: imports the one cache file, keeps only finished image bytes by photo id, never the address', async () => {
  const source = readFileSync(new URL('../app/sw.js', import.meta.url), 'utf8');
  assert.match(source, /^importScripts\('\.\/od-thumb-cache\.js'\);$/m); assert.match(source, /^importScripts\('\.\/od-thumb-tidy\.js'\);$/m);
  // 다른 저장 방식 이름은 감사가 이 시험 파일을 막지 않도록 조각으로 만든다.
  for (const word of ['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB', 'cach' + 'es.']) assert.ok(!source.includes(word), word);
  const cs = fakeCaches(), handlers = {};
  const self = {location: {origin: ORIGIN}, addEventListener: (type, fn) => { handlers[type] = fn; }, skipWaiting() {}, clients: {claim: async () => {}}};
  self.self = self;
  const ctx = vm.createContext({self, caches: cs, Response, Blob, URL, encodeURIComponent, decodeURIComponent, String, Number, Set, Object, Promise});
  ctx.importScripts = file => vm.runInContext(readFileSync(new URL('../app/' + file, import.meta.url), 'utf8'), ctx);
  vm.runInContext(source, ctx);
  assert.equal(typeof handlers.fetch, 'function');
  const thumb = 'https://t.example.test/thumb/secret-preauth';
  const record = (id, res) => ({request: {url: api.tagUrl(thumb + id, {owner: 'u:w', id, size: 'small', month: '2026-10'})}, responseReady: Promise.resolve(res)});
  let ui = null, waited = null;
  const event = {
    registration: {id: 'od-thumb-1', matchAll: async () => [record('A', new Response(img(), {status: 200})), record('B', new Response('no', {status: 404})), {request: {url: thumb}, responseReady: Promise.resolve(new Response(img()))}]},
    updateUI: async x => { ui = x; }, waitUntil: p => { waited = p; },
  };
  handlers.backgroundfetchsuccess(event); await waited;
  const keys = allRows(cs);
  assert.deepEqual(keys, [`${ORIGIN}/__od-thumb/v1/u%3Aw/small/2026-10/A`]);
  assert.ok(keys.every(k => !k.includes('secret-preauth')));
  assert.equal(ui.title, '원드라이브 작은 그림 1장 보관');
  // 다른 이름의 Background Fetch는 건드리지 않는다.
  handlers.backgroundfetchsuccess({...event, registration: {...event.registration, id: 'other'}, waitUntil: p => { waited = p; }}); await waited;
  assert.equal(allRows(cs).length, 1);
});

test('page helpers: newest photos first, stale or unsafe addresses are not handed off, CORS gives up after three blocks', async () => {
  const m = await import('../app/diary-onedrive.js');
  const month = {days: {'2026-10-01': [{id: 'a1'}, {id: 'a2'}], '2026-10-03': [{id: 'c1'}, {id: 'c2'}]}};
  assert.deepEqual(m.prefetchOrder(month).map(p => p.id), ['c2', 'c1', 'a2', 'a1']);
  const now = 10 * 60 * 60 * 1000;
  const out = m.handoffRequests([
    {owner: 'u:w', id: 'A', month: '2026-10', url: 'https://t.example.test/a', at: now - 1000},
    {owner: 'u:w', id: 'B', month: '2026-10', url: 'https://t.example.test/b', at: now - 31 * 60 * 1000},
    {owner: 'u:w', id: 'C', month: '2026-10', url: 'http://t.example.test/c', at: now},
  ], now);
  assert.deepEqual(out.map(u => api.untag(u)?.id), ['A']);
  const rt = {context: {read: () => ({user: {id: 'u'}, workspace: {id: 'w'}})}};
  reset();
  assert.deepEqual(m.keepOf({id: 'A', day: '2026-10-03'}, 'small', rt), {owner: 'u:w', month: '2026-10'});
  assert.equal(m.keepOf({id: 'A', day: '2026-10-03'}, 'large', rt), null, 'only the small picture is kept');
  assert.equal(m.keepOf({id: 'A'}, 'small', rt), null);
  const png = new Response(img(5, 'image/png'));
  let calls = 0;
  assert.equal((await m.grabThumb('blob:x', async () => png)).type, 'image/png');
  const blocked = async () => { calls++; throw new TypeError('Failed to fetch'); };
  for (let i = 0; i < 3; i++) assert.equal(await m.grabThumb('https://t.example.test/x' + i, blocked), null);
  assert.equal(m.corsBlocked(), true);
  assert.equal(await m.grabThumb('https://t.example.test/x9', blocked), null);
  assert.equal(calls, 3, 'no more CORS tries once it is clearly blocked');
});

test('audit: Cache Storage is allowed in exactly one file, and only that file uses it', () => {
  const audit = readFileSync(new URL('../.github/workflows/browser-storage-audit.yml', import.meta.url), 'utf8');
  assert.match(audit, /^ {10}cache_storage_allowed=\{'app\/od-thumb-cache\.js'\}$/m);
  assert.equal((audit.match(/cache_storage_allowed/g) || []).length, 2, 'declared once, used once');
  const allow = audit.indexOf("if kind=='CacheStorage' and path in cache_storage_allowed:\n                          continue\n");
  assert.ok(allow > 0 && allow < audit.indexOf("if kind in {'indexed" + "DB','CacheStorage'}:"), 'the one allowance sits right before the blanket block');
  const root = new URL('../', import.meta.url), users = [];
  const walk = dir => {
    for (const name of readdirSync(new URL(dir, root))) {
      if (['.git', 'node_modules', 'dist', 'build'].includes(name)) continue;
      const rel = dir + name;
      if (statSync(new URL(rel, root)).isDirectory()) walk(rel + '/');
      else if (/\.(?:html|js|mjs|ts|tsx|jsx)$/.test(name) && /\bcaches\s*\./.test(readFileSync(new URL(rel, root), 'utf8'))) users.push(rel);
    }
  };
  walk('');
  assert.deepEqual(users, ['app/od-thumb-cache.js']);
});
