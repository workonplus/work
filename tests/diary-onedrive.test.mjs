import { test } from 'node:test';
import assert from 'node:assert/strict';
// JOURNAL-일기원드라이브 2단계: 일기의 원드라이브 사진·별표 데이터 층. 지어낸 runtime만 쓴다(네트워크 없음).
const mod = import('../app/diary-onedrive.js');
function runtime(reply = () => ({})) {
  const calls = [];
  return {calls, config:{url:'https://x.invalid', key:'k'}, context:{read:() => ({user:{id:'u'}, workspace:{id:'w'}})},
    session:{ensure:async () => true, read:() => ({access_token:'t'})},
    api:async (path, options = {}) => { calls.push({path, ...options}); return reply(path, options); }};
}

test('status keeps only the safe fields; auth-start follows only the Microsoft sign-in address', async () => {
  const m = await mod;
  assert.deepEqual(await m.odStatus(runtime(() => ({configured:true, connected:true, folder:{name:'카메라'}, whole:true, can_delete:true, refresh_token:'x'}))), {configured:true, connected:true, folder:{name:'카메라'}, whole:true, canDelete:true});
  assert.deepEqual(await m.odStatus(runtime(() => ({}))), {configured:false, connected:false, folder:null, whole:false, canDelete:false});
  assert.equal(await m.odAuthStart(runtime(() => ({url:'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?x=1'}))), 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?x=1');
  for (const url of ['https://evil.example/x', 'http://login.microsoftonline.com/x', 'javascript:alert(1)', null]) await assert.rejects(m.odAuthStart(runtime(() => ({url}))), /onedrive_unavailable/);
});

// PHOTO-폴더스위치: 아직 '고른 폴더 하나' 연결이면 전체 보기로 바꾸기를 한 번 부탁하고 다시 읽는다. 서버가 모르면(action_invalid) 그 뒤로 묻지 않는다.
test('status asks the server once to switch an old connection to the whole drive; an old server is asked only once', async () => {
  const m = await mod;
  let whole = false;
  const rt = runtime((path, o) => o.body.action === 'whole-drive' ? (whole = true, {whole:true, changed:true}) : {configured:true, connected:true, folder:{name:whole ? 'OneDrive' : '카메라'}, whole, can_delete:true});
  assert.deepEqual(await m.odStatus(rt), {configured:true, connected:true, folder:{name:'OneDrive'}, whole:true, canDelete:true});
  assert.deepEqual(rt.calls.map(c => c.body.action), ['status', 'whole-drive', 'status']);
  const old = runtime((path, o) => { if (o.body.action === 'whole-drive') throw new Error('action_invalid'); return {configured:true, connected:true, folder:{name:'카메라'}, can_delete:true}; });
  assert.equal((await m.odStatus(old)).whole, false); assert.equal((await m.odStatus(old)).whole, false);
  assert.deepEqual(old.calls.map(c => c.body.action), ['status', 'whole-drive', 'status']);
});

test('every Edge call is a POST with one action; delete always carries confirm', async () => {
  const m = await mod, rt = runtime(() => ({folders:[{id:'F1', name:'가'}, {id:5}], deleted:true}));
  assert.deepEqual(await m.odFolders(rt), [{id:'F1', name:'가'}]);
  await m.odFolders(rt, 'F1'); await m.odFolderSet(rt, 'F1'); await m.odDelete(rt, 'A1'); await m.odDisconnect(rt); await m.odAuthFinish(rt, {code:'c', state:'s'});
  assert.deepEqual(rt.calls.map(c => c.body), [{action:'folders'}, {action:'folders', parent_id:'F1'}, {action:'folder-set', folder_id:'F1'}, {action:'photo-delete', id:'A1', confirm:true}, {action:'disconnect'}, {action:'auth-finish', code:'c', state:'s'}]);
  assert.ok(rt.calls.every(c => c.method === 'POST' && c.path === '/functions/v1/onedrive-photos' && c.singleFlight === false));
});

test('month photos: asks the month, drops malformed days and entries', async () => {
  const m = await mod;
  const rt = runtime(() => ({days:{'2026-10-03':[{id:'A', name:'a.jpg', taken_at:'2026-10-03T01:00:00Z', approx:true}, {name:'no id'}], 'bad':[{id:'B'}], '2026-10-04':'x'}, truncated:true}));
  assert.deepEqual(await m.odPhotos(rt, 2026, 9), {days:{'2026-10-03':[{id:'A', name:'a.jpg', taken_at:'2026-10-03T01:00:00Z', approx:true}]}, truncated:true});
  assert.equal(rt.calls[0].body.month, '2026-10');
});

test('stars: month read is workspace + day range; add sends the four columns and treats 409 as done; remove is exact', async () => {
  const m = await mod, rt = runtime(() => [{source:'onedrive', item_key:'A!1', taken_day:'2026-10-03'}, {source:'other', item_key:'x'}]);
  assert.deepEqual(await m.readStars(2026, 9, rt), [{source:'onedrive', item_key:'A!1', taken_day:'2026-10-03'}]);
  const q = new URL(rt.calls[0].path, 'https://x.invalid').searchParams;
  assert.equal(q.get('workspace_id'), 'eq.w'); assert.deepEqual(q.getAll('taken_day'), ['gte.2026-10-01', 'lte.2026-10-31']);
  await assert.rejects(m.readStars(2026, 9, runtime(() => ({}))));
  const add = runtime(); await m.addStar({source:'upload', key:'f1', day:'2026-10-03'}, add);
  assert.deepEqual(add.calls[0].body, {workspace_id:'w', source:'upload', item_key:'f1', taken_day:'2026-10-03'}); assert.equal(add.calls[0].method, 'POST');
  await m.addStar({source:'upload', key:'f1', day:'2026-10-03'}, runtime(() => { throw Object.assign(new Error('dup'), {status:409}); }));
  await assert.rejects(m.addStar({source:'upload', key:'f1', day:'2026-10-03'}, runtime(() => { throw Object.assign(new Error('x'), {status:500}); })));
  for (const bad of [{source:'x', key:'a', day:'2026-10-03'}, {source:'upload', key:'', day:'2026-10-03'}, {source:'upload', key:'a', day:'nope'}]) await assert.rejects(m.addStar(bad, runtime()));
  const rm = runtime(); await m.removeStar({source:'onedrive', key:'A!1'}, rm);
  assert.equal(rm.calls[0].method, 'DELETE'); assert.match(rm.calls[0].path, /workspace_id=eq\.w&source=eq\.onedrive&item_key=eq\.A!1$/);
});

test('day items: uploads first, then OneDrive; the star key tells the sources apart; label shows Seoul time', async () => {
  const m = await mod;
  const row = {id:'d1', attachments:[{drive_file_id:'f1', mime_type:'image/jpeg'}, {drive_file_id:'doc', mime_type:'application/pdf'}]};
  const month = {days:{'2026-10-03':[{id:'A', name:'a.jpg', taken_at:'2026-10-03T05:30:00Z', approx:false}, {id:'B', name:'b.jpg', taken_at:'2026-10-03T06:00:00Z', approx:true}]}};
  const items = m.dayItems('2026-10-03', row, month);
  assert.deepEqual(items.map(i => m.starKey(i.source, i.key)), ['upload:f1', 'onedrive:A', 'onedrive:B']);
  assert.deepEqual(m.dayItems('2026-10-04', null, month), []);
  assert.deepEqual(m.dayItems('2026-10-03', null, null), []);
  assert.equal(m.takenLabel(items[1]), '14:30'); assert.equal(m.takenLabel(items[2]), '대략 15:00'); assert.equal(m.takenLabel({taken_at:'x'}), '');
});

test('return values from the Microsoft round trip are read once and cleared from the address', async () => {
  const m = await mod, replaced = [];
  const loc = {hash:'#onedrive_code=abc&onedrive_state=s.t&keep=1', pathname:'/work/app/', search:'?view=diary'};
  const hist = {state:{k:1}, replaceState:(...a) => replaced.push(a)};
  assert.deepEqual(m.takeOdReturn(loc, hist), {code:'abc', state:'s.t'});
  assert.deepEqual(replaced, [[{k:1}, '', '/work/app/?view=diary#keep=1']]);
  assert.equal(m.takeOdReturn({hash:'', pathname:'/', search:''}, hist), null);
  assert.equal(m.takeOdReturn({hash:'#other=1', pathname:'/', search:''}, hist), null);
  assert.deepEqual(m.takeOdReturn({hash:'#onedrive_error=access_denied', pathname:'/', search:''}, hist), {error:'access_denied'});
  assert.deepEqual(m.takeOdReturn({hash:'#onedrive_error=%3Cscript%3E', pathname:'/', search:''}, hist), {error:'unknown'});
  assert.deepEqual(m.takeOdReturn({hash:'#onedrive_code=only', pathname:'/', search:''}, hist), {error:'unknown'});
});

test('error text comes from the Edge error code and never shows raw server text', async () => {
  const m = await mod;
  assert.match(m.odErrorText(new Error('onedrive_reconnect_needed')), /다시 연결/);
  assert.match(m.odErrorText(new Error('onedrive_outside_folder')), /폴더 밖/);
  assert.match(m.odErrorText(Object.assign(new Error('x'), {status:401})), /로그인/);
  assert.match(m.odErrorText(new Error('SELECT secret FROM t')), /받지 못했어요/);
});

test('photo bytes: one POST per photo and size; 429 carries retry_after; 404/403 are final', async () => {
  const m = await mod, rt = runtime(), seen = [];
  globalThis.URL.createObjectURL = () => 'blob:1';
  let reply = () => new Response(new Blob(['x']), {headers:{'content-type':'image/jpeg'}});
  const fetcher = async (url, init) => { seen.push({url, body:JSON.parse(init.body), auth:init.headers.Authorization}); return reply(); };
  assert.equal(await m.odPhotoBytes(rt, 'A1', 'large', fetcher), 'blob:1');
  assert.deepEqual(seen[0].body, {action:'photo', id:'A1', size:'large'}); assert.equal(seen[0].url, 'https://x.invalid/functions/v1/onedrive-photos'); assert.equal(seen[0].auth, 'Bearer t');
  reply = () => new Response(JSON.stringify({error:'onedrive_throttled', retry_after:12}), {status:429, headers:{'content-type':'application/json'}});
  await assert.rejects(m.odPhotoBytes(rt, 'A1', 'small', fetcher), e => e.code === 'throttled' && e.retryAfter === 12);
  reply = () => new Response('{}', {status:404}); await assert.rejects(m.odPhotoBytes(rt, 'A1', 'small', fetcher), e => e.code === 'missing');
  reply = () => new Response('{}', {status:403}); await assert.rejects(m.odPhotoBytes(rt, 'A1', 'small', fetcher), e => e.code === 'outside');
  reply = () => new Response('{}', {status:502}); await assert.rejects(m.odPhotoBytes(rt, 'A1', 'small', fetcher), /photo/);
});

test('photo addresses: one POST for many ids; only safe https addresses are kept; old server and 429 are told apart', async () => {
  const m = await mod;
  const rt = runtime(() => ({urls:{A:'https://thumbs.example.test/a?x=1', B:'http://thumbs.example.test/b', C:'https://127.0.0.1/c', D:'javascript:alert(1)'}, failed:{E:'outside', F:7}, retry_after:5}));
  const out = await m.odPhotoUrls(rt, ['A', 'B', 'C', 'D', 'E', 'F'], 'small');
  assert.deepEqual(rt.calls[0].body, {action:'photo-urls', ids:['A', 'B', 'C', 'D', 'E', 'F'], size:'small'});
  assert.deepEqual([...out.urls], [['A', 'https://thumbs.example.test/a?x=1']]);
  assert.deepEqual([...out.failed], [['E', 'outside']]);
  assert.equal(out.retryAfter, 5);
  const proto = await m.odPhotoUrls(runtime(() => JSON.parse('{"urls":{}}')), ['__proto__'], 'small');
  assert.equal(proto.urls.size, 0);
  await assert.rejects(m.odPhotoUrls(runtime(() => { throw Object.assign(new Error('action_invalid'), {status:400}); }), ['A']), e => e.code === 'unsupported');
  await assert.rejects(m.odPhotoUrls(runtime(() => { throw Object.assign(new Error('onedrive_throttled'), {status:429, retryAfter:9}); }), ['A']), e => e.code === 'throttled' && e.retryAfter === 9);
  await assert.rejects(m.odPhotoUrls(runtime(() => { throw Object.assign(new Error('onedrive_unavailable'), {status:503}); }), ['A']), /onedrive_unavailable/);
  for (const bad of ['https://localhost/x', 'https://a.internal/x', 'https://u:p@a.example/x', 'https://[::1]/x', 'ftp://a.example/x', 7]) assert.equal(m.safeThumbUrl(bad), null, String(bad));
});

// 화면 단위: 지어낸 문서와 지어낸 IntersectionObserver로 칸이 보일 때만 받는지, 실패하면 간격을 두고 다시 받는지 본다.
function fakeDom() {
  const observers = [];
  const el = tag => {
    const node = {tagName:tag, dataset:{}, children:[], attrs:{}, isConnected:true, hidden:false,
      append(...k) { node.children.push(...k); }, remove() { node.isConnected = false; node.removed = true; },
      setAttribute(k, v) { node.attrs[k] = v; }, removeAttribute(k) { delete node.attrs[k]; if (k === 'src') node.src = undefined; }};
    return node;
  };
  globalThis.document = {createElement:el};
  globalThis.IntersectionObserver = class { constructor(cb, opts) { this.cb = cb; this.opts = opts; this.targets = new Set(); observers.push(this); }
    observe(t) { this.targets.add(t); } unobserve(t) { this.targets.delete(t); } };
  const show = (box, kind, on) => { for (const o of observers) if (!!o.opts === (kind === 'near') && o.targets.has(box)) o.cb([{target:box, isIntersecting:on}]); };
  return {observers, show};
}
// 모듈이 관찰자를 한 번만 만들므로 지어낸 문서도 하나만 쓴다.
let sharedDom = null;
const dom1 = () => (sharedDom ||= fakeDom());
const flush = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setTimeout(r, 0)); };

test('photo cell: asks only when on screen or about to be; a cell that leaves before its turn is taken back', async () => {
  const m = await mod, dom = dom1(), asked = [];
  const rt = runtime();
  m.odThumbLoader(rt, {fetchUrls:async ids => { asked.push(ids); return {urls:Object.fromEntries(ids.map(id => [id, 'https://t.example.test/' + id]))}; }, fetchBytes:async () => 'blob:x', gatherMs:0});
  const boxes = ['A', 'B', 'C'].map(id => m.odPhotoElement({id}, 'small', {rt}));
  await flush();
  assert.deepEqual(asked, [], 'nothing until a cell is near the screen');
  assert.equal(dom.observers.find(o => o.opts).opts.rootMargin, '200px 0px 100% 0px');
  dom.show(boxes[0], 'view', true); dom.show(boxes[1], 'near', true); dom.show(boxes[2], 'near', true); dom.show(boxes[2], 'near', false);
  await flush();
  assert.deepEqual(asked, [['A', 'B']], 'visible first, the near one in the same batch, the one that left is not asked');
  const img = boxes[0].children[0];
  assert.equal(img.src, 'https://t.example.test/A'); assert.equal(img.referrerPolicy, 'no-referrer');
  img.onload(); assert.equal(boxes[0].dataset.state, 'shown');
  m.clearOdPhotoCache();
});

test('photo cell: a failed picture waits and tries again by itself, then rests with a small ↻ until it comes back on screen', async () => {
  const m = await mod, dom = dom1(), rt = runtime();
  const timers = []; const realTimeout = globalThis.setTimeout;
  let calls = 0;
  m.odThumbLoader(rt, {fetchUrls:async () => { calls++; throw new Error('session'); }, fetchBytes:async () => 'blob:x', gatherMs:0});
  globalThis.setTimeout = (f, ms) => { if (ms >= 1000) { timers.push({f, ms}); return 0; } return realTimeout(f, ms); };
  try {
    const box = m.odPhotoElement({id:'A'}, 'small', {rt});
    dom.show(box, 'view', true); await flush();
    for (const wait of [3000, 6000, 12000, 24000]) {
      assert.equal(box.dataset.state, 'retry'); assert.equal(timers.at(-1).ms, wait);
      timers.at(-1).f(); await flush();
    }
    assert.equal(calls, 5);
    assert.equal(box.dataset.state, 'link');
    assert.equal(box.dataset.imgState, 'failed'); assert.equal(box.dataset.imgWhy, 'session');
    assert.equal(box.children.at(-1).textContent, '↻');
    assert.ok(!box.children.some(c => c.tagName === 'img' && c.src), 'no broken picture left behind');
    assert.equal(timers.length, 4, 'no endless retry while it stays on screen');
    // 화면에서 나갔다가 다시 들어오면(3초 넘게 지난 뒤) 처음부터 다시 받는다.
    const realNow = Date.now; Date.now = () => realNow() + 5000;
    try { dom.show(box, 'view', false); dom.show(box, 'view', true); await flush(); } finally { Date.now = realNow; }
    assert.equal(calls, 6); assert.equal(box.dataset.state, 'retry');
  } finally { globalThis.setTimeout = realTimeout; }
  m.clearOdPhotoCache();
});

// S59-12 OPS-빠진일2차 6: library 칸의 folder(든 원드라이브 폴더 id)를 그대로 넘긴다. 항목 id 모양이 아니면 null, 옛 서버(칸 없음)도 null.
test('library keeps the folder id of each photo (OneDrive item id shape only); an old server without it gives null', async () => {
  const m = await mod;
  const row = (id, extra = {}) => ({id, name:'a.jpg', taken_at:'2026-10-01T01:00:00.000Z', day:'2026-10-01', kind:'photo', size_bytes:1, ...extra});
  const rt = runtime(() => ({items:[row('A1', {folder:'F1!100'}), row('A2'), row('A3', {folder:'../x'}), row('A4', {folder:'a b'}), row('A5', {folder:'F'.repeat(201)})], next_cursor:null}));
  const {items} = await m.odLibrary(rt);
  assert.deepEqual(items.map(i => i.folder), ['F1!100', null, null, null, null]);
});

// ── 요청 #4954 미리 받기: 달별 장수(photo-months)를 한 번 묻고, 기기에 든 장수와 다른 달만 달 목록(photos)을 묻는다 ──
// 지어낸 서버·지어낸 Cache Storage만 쓴다. 장수가 같으면 그 달 요청 0, 서버가 이 동작을 모르면 예전 요청 수 그대로.
const NOW_YM = [2026, 9]; // 2026-10
const ymAt = back => { const d = new Date(Date.UTC(NOW_YM[0], NOW_YM[1] - back, 1)); return d.toISOString().slice(0, 7); };
let freshNo = 0;
async function prefetchWorld({months = 36, perMonth = 60, missing = {}, knows = true, monthsError = null, prefetchMax = null, extra = []} = {}) {
  const rows = new Map(), url = k => (typeof k === 'string' ? k : k.url);
  // 통은 달마다 하나(app/od-thumb-cache.js). rows 한 표에 담고 주소의 달로 통을 가른다.
  const shelfOf = u => `od-thumb-v1/${new URL(u).pathname.split('/')[5]}`;
  const cacheOf = name => ({async match(k) { return rows.get(url(k))?.clone(); }, async put(k, r) { rows.set(url(k), r.clone()); }, async delete(k) { return rows.delete(url(k)); }, async keys() { return [...rows.keys()].filter(u => shelfOf(u) === name).map(u => ({url: u})); }});
  const saved = Object.fromEntries(['caches', 'fetch', 'requestIdleCallback', 'document', 'ODThumbCache'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const set = (k, v) => Object.defineProperty(globalThis, k, {value: v, configurable: true, writable: true});
  set('caches', {open: async name => cacheOf(name), has: async name => [...rows.keys()].some(u => shelfOf(u) === name), match: async (k, {cacheName}) => (shelfOf(url(k)) === cacheName ? rows.get(url(k))?.clone() : undefined), keys: async () => [...new Set([...rows.keys()].map(shelfOf))], delete: async name => { let n = 0; for (const u of [...rows.keys()]) if (shelfOf(u) === name) { rows.delete(u); n++; } return n > 0; }});
  set('requestIdleCallback', fn => setImmediate(fn));
  set('fetch', async u => { images.push(String(u)); return new Response(new Uint8Array(20), {headers: {'Content-Type': 'image/jpeg'}}); });
  const doc = Object.assign(new EventTarget(), {visibilityState: 'visible', querySelectorAll: () => []});
  set('document', doc);
  await mod;
  const real = saved.ODThumbCache.value;
  if (prefetchMax) set('ODThumbCache', {...real, create: o => real.create({...o, limits: {prefetchMax}})});
  const images = [], server = {};
  for (let b = 0; b < months; b++) server[ymAt(b)] = Array.from({length: perMonth}, (_, i) => `${ymAt(b)}-${String(i).padStart(3, '0')}`);
  const store = real.create();
  const keep = (ym, id) => rows.set(store.keyOf('u:w', 'small', ym, id), new Response(new Uint8Array(20), {headers: {'Content-Type': 'image/jpeg', 'X-OD-Bytes': '20', 'X-OD-At': String(Date.now())}}));
  for (const [ym, ids] of Object.entries(server)) for (const id of ids.slice(missing[ym] || 0)) keep(ym, id);
  for (const [ym, id] of extra) keep(ym, id);
  const lists = ym => ({days: Object.fromEntries(Object.entries(Object.groupBy(server[ym] || [], id => `${ym}-${String(1 + Number(id.slice(-3)) % 28).padStart(2, '0')}`)).map(([d, ids]) => [d, ids.map(id => ({id, name: id + '.jpg', taken_at: d + 'T01:00:00.000Z', approx: false}))])), truncated: false});
  const count = {}, bytes = {};
  const rt = runtime(async (path, {body}) => {
    count[body.action] = (count[body.action] || 0) + 1;
    let out;
    if (body.action === 'photo-months') { if (!knows) throw new Error('action_invalid'); if (monthsError) throw monthsError; out = {months: Object.fromEntries(Object.entries(server).map(([k, v]) => [k, v.length])), total: months * perMonth, indexing: false}; }
    else if (body.action === 'photos') { await world.onList?.(body.month); out = {month: body.month, ...lists(body.month)}; }
    else if (body.action === 'photo-urls') out = {urls: Object.fromEntries(body.ids.map(id => [id, `https://thumbs.example.test/${body.size}/${id}`])), failed: {}};
    else throw new Error('action_invalid');
    bytes[body.action] = (bytes[body.action] || 0) + JSON.stringify(out).length;
    return out;
  });
  // 시험마다 앱을 새로 켠 것처럼 모듈을 새로 읽는다(탭 메모리가 비어 있음).
  const world = {m: await import(`../app/diary-onedrive.js?fresh=${++freshNo}`), rt, count, bytes, rows, store, server, images, doc,
    first: lists(ymAt(0)),
    async run({first = true} = {}) { assert.equal(world.m.odStartPrefetch(...NOW_YM, first ? world.first : null, {rt}), true); await world.done(); return world; },
    async done() { for (let i = 0; i < 5000 && world.m.prefetchState().active; i++) await new Promise(r => setTimeout(r, 2)); assert.equal(world.m.prefetchState().active, false, 'prefetch ends'); },
    close() { world.m.odStopPrefetch(); for (const [k, d] of Object.entries(saved)) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]; }};
  return world;
}
const withWorld = async (options, fn) => { const w = await prefetchWorld(options); try { return await fn(w); } finally { w.close(); } };

test('prefetch: 36 kept months ask the counts once and one month list (the recent 100 photos); an old server walks as before', async () => {
  const kept = await withWorld({}, async w => { await w.run(); assert.equal(w.rt.calls.find(c => c.body.action === 'photo-months').back, true); return {...w.count}; });
  assert.equal(kept['photo-months'], 1); assert.equal(kept.photos, 1);
  // 예전: 이번 달 말고 35달 + 빈 달 24.
  await withWorld({knows: false}, async w => {
    await w.run(); assert.equal(w.count.photos, 35 + 24); assert.equal(w.count['photo-months'], 1);
    await w.run(); assert.equal(w.count['photo-months'], 1, '이번 접속 동안 다시 묻지 않는다'); assert.equal(w.count.photos, 2 * (35 + 24));
  });
});

test('prefetch: only the month whose count differs is listed; its missing small pictures are kept and deleted ones go', async () => {
  const ym = ymAt(20);
  await withWorld({missing: {[ym]: 3}}, async w => {
    await w.run(); assert.equal(w.count.photos, 2);
    assert.deepEqual(await w.store.monthIds('u:w', 'small', ym), new Set(w.server[ym]));
    assert.deepEqual(w.images.filter(u => u.includes('/small/')).length, 3);
  });
  await withWorld({extra: [[ym, 'DELETED-IN-ONEDRIVE']]}, async w => { await w.run(); assert.equal(w.count.photos, 2); assert.ok(!(await w.store.monthIds('u:w', 'small', ym)).has('DELETED-IN-ONEDRIVE')); });
});

test('prefetch: nothing kept yet gives the same pictures with and without the counts (order newest month first)', async () => {
  const all = Object.fromEntries(Array.from({length: 5}, (_, b) => [ymAt(b), 30]));
  const run = knows => withWorld({months: 5, perMonth: 30, missing: all, knows}, async w => { await w.run({first: false}); return {kept: [...w.rows.keys()], images: w.images, lists: w.rt.calls.filter(c => c.body.action === 'photos').map(c => c.body.month)}; });
  const now = await run(true), old = await run(false);
  assert.deepEqual(now.images, old.images); assert.deepEqual(now.kept, old.kept);
  assert.deepEqual(now.lists, Array.from({length: 5}, (_, b) => ymAt(b))); assert.deepEqual(old.lists.slice(0, 5), now.lists);
});

test('prefetch: at the keep limit no month list is asked for months that would not be kept', async () => {
  await withWorld({months: 10, missing: {[ymAt(6)]: 60, [ymAt(7)]: 60}, prefetchMax: 8 * 60}, async w => { await w.run(); assert.equal(w.count['photo-months'], 1); assert.equal(w.count.photos, 1); });
});

test('prefetch: other failures stop this round; a changed person or a closed page stops it; a hidden page waits', async () => {
  await withWorld({monthsError: Object.assign(new Error('onedrive_throttled'), {status: 429})}, async w => { await w.run(); assert.equal(w.count.photos, undefined); });
  const missing = Object.fromEntries(Array.from({length: 10}, (_, b) => [ymAt(b + 3), 60]));
  await withWorld({missing}, async w => {
    w.onList = async ym => { if (ym === ymAt(4)) w.m.odStopPrefetch(); };
    w.m.odStartPrefetch(...NOW_YM, w.first, {rt: w.rt}); await w.done(); await new Promise(r => setTimeout(r, 30));
    assert.deepEqual(w.rt.calls.filter(c => c.body.action === 'photos').map(c => c.body.month), [ymAt(1), ymAt(3), ymAt(4)]);
  });
  await withWorld({missing}, async w => {
    w.doc.visibilityState = 'hidden';
    w.m.odStartPrefetch(...NOW_YM, w.first, {rt: w.rt}); await new Promise(r => setTimeout(r, 40));
    assert.equal(w.count['photo-months'], undefined, '가려진 동안 묻지 않는다');
    w.doc.visibilityState = 'visible'; w.doc.dispatchEvent(new Event('visibilitychange')); await w.done(); assert.equal(w.count['photo-months'], 1);
  });
});

test('prefetch: emptying the copies (sign-out, another tab) stops it and nothing is written back', async () => {
  await withWorld({months: 6, missing: Object.fromEntries(Array.from({length: 6}, (_, b) => [ymAt(b), 60]))}, async w => {
    let asked = 0; w.onList = async () => { if (++asked === 2) await globalThis.ODThumbCache.create().clear(); };
    await w.run(); await new Promise(r => setTimeout(r, 20));
    assert.equal(asked, 2, 'no more month lists'); assert.deepEqual([...w.rows.keys()], []);
  });
});

test('photo-months: only well-shaped months are kept; a malformed answer means the old way', async () => {
  const m = await mod;
  assert.deepEqual(await m.odPhotoMonths(runtime(() => ({months: {'2026-10': 3, '2026-13': 1, x: 2, '2026-09': '4', '2026-08': 0, '2026-07': 1.5}}))), {months: {'2026-10': 3}});
  for (const bad of [{}, null, {months: []}, {months: 'x'}]) assert.equal(await m.odPhotoMonths(runtime(() => bad)), null);
  await assert.rejects(m.odPhotoMonths(runtime(() => { throw new Error('onedrive_unavailable'); })), /onedrive_unavailable/);
});

// 10년 치(120달 × 25장, 보관 상한 4,000장 안) 사진을 다 받아 둔 폰에서 앱을 켤 때의 요청 수·받는 크기.
test('prefetch: ten years of kept photos — requests and bytes on app start', async t => {
  const run = knows => withWorld({months: 120, perMonth: 25, knows}, async w => { await w.run(); return {lists: w.count.photos, counts: w.count['photo-months'] || 0, bytes: (w.bytes.photos || 0) + (w.bytes['photo-months'] || 0)}; });
  const old = await run(false), now = await run(true);
  assert.equal(old.lists, 119 + 24); assert.equal(now.lists, 3, '최근 100장(25장씩 4달)까지만, 이번 달은 받아 둔 것'); assert.equal(now.counts, 1);
  assert.ok(now.bytes * 20 < old.bytes, `${old.bytes} -> ${now.bytes}`);
  t.diagnostic(`lists ${old.lists} -> ${now.lists}, photo-months 0 -> ${now.counts}, bytes ${old.bytes} -> ${now.bytes}`);
});

// DIARY-날짜바꾸기(요청 5190): 일기가 다른 달로 가면 올린 사진 별표의 날짜도 옮긴다.
test('moveUploadStars: 지우고 새 날짜로 넣고, 끝내 못 넣으면 옛 날짜로라도 남긴 뒤 false', async () => {
  const m = await mod, day = '2026-09-20', old = '2026-10-03', log = [];
  const server = fails => runtime((path, o = {}) => {
    if (!o.method) { assert.match(path, /source=eq\.upload&item_key=in\.\(a,b\)/); return [{source:'upload', item_key:'a', taken_day:old}, {source:'upload', item_key:'b', taken_day:day}]; }
    log.push(o.method === 'DELETE' ? 'x' : o.body.taken_day);
    if (o.method === 'POST' && o.body.taken_day === day && fails-- > 0) throw new Error('offline');
    return [];
  });
  assert.equal(await m.moveUploadStars(['a', 'b'], day, server(0)), true); assert.deepEqual(log.splice(0), ['x', day]);
  assert.equal(await m.moveUploadStars(['a', 'b'], day, server(1)), true); assert.deepEqual(log.splice(0), ['x', day, day]);
  assert.equal(await m.moveUploadStars(['a', 'b'], day, server(2)), false); assert.deepEqual(log.splice(0), ['x', day, day, old]);
  assert.equal(await m.moveUploadStars(['a'], day, runtime(() => { throw new Error('offline'); })), false); assert.equal(await m.moveUploadStars([], day, null), true);
});

// 앱을 10분 넘게 가렸다 다시 보면 미리 받기가 다시 시작된다: 이 탭에서 이미 본 달은 서버 장수가 그대로면 목록을 다시 묻지 않는다(보관 장수가 끝내 안 맞는 달 포함).
test('prefetch: a restart in the same tab lists only the months whose server count changed', async () => {
  await withWorld({months: 30, missing: Object.fromEntries(Array.from({length: 29}, (_, i) => [ymAt(i + 1), 2]))}, async w => {
    await w.run(); const first = w.count.photos; assert.equal(first, 29);
    w.rows.clear(); // 기기 보관분이 남지 않는 경우
    await w.run(); assert.equal(w.count.photos, first, '다시 묻지 않는다'); assert.equal(w.count['photo-months'], 2);
    w.server[ymAt(5)].push(`${ymAt(5)}-999`);
    await w.run(); assert.equal(w.count.photos, first + 1, '장수가 바뀐 달만');
  });
});
