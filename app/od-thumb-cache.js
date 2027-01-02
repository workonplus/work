// OD-폰보관: 원드라이브 작은 그림 사본을 이 브라우저의 Cache Storage에 보관한다('기기 저장 금지'의 예외 둘 — 범위·상한·까닭은 docs/design-decisions.md "OD-폰보관").
// - 이 파일만 Cache Storage를 쓴다(Browser storage audit). 그림 바이트만 두고 주소·토큰·파일 이름은 넣지 않는다. 언제 지워져도 다시 받는다.
// - 키는 /__od-thumb/v1/주인/크기/달/사진 id(가짜 주소). 칸 둘: od = 원드라이브 작은 그림(달마다 통 하나), photo = 옷장·식물 작은 사본(달 자리에 판, 30일).
// 화면(import)과 서비스 워커(importScripts) 양쪽에서 읽으므로 export 없이 self.ODThumbCache에 얹는다.
(function (root) {
  'use strict';
  const NAME = 'od-thumb-v1';
  const PREFIX = '/__od-thumb/v1/';
  const SIZES = new Set(['small']);
  const LIMITS = Object.freeze({maxEntries: 50000, maxBytes: 3 * 1024 * 1024 * 1024, prefetchMax: 4000, maxItemBytes: 2 * 1024 * 1024, touchMs: 24 * 3600 * 1000, pruneEvery: 25});
  const monthRe = /^\d{4}-(0[1-9]|1[0-2])$/;
  const PHOTO_LIMITS = Object.freeze({maxEntries: 1500, maxBytes: 60 * 1024 * 1024, maxItemBytes: 256 * 1024, touchMs: Infinity, maxAgeMs: 30 * 24 * 3600 * 1000, pruneEvery: 25});
  const SPACES = Object.freeze({
    od: {name: NAME, prefix: PREFIX, group: monthRe, limits: LIMITS},
    photo: {name: 'photo-thumb-v1', prefix: '/__photo-thumb/v1/', group: /^[A-Za-z0-9_-]{1,64}$/, limits: PHOTO_LIMITS},
  });
  const idOk = id => typeof id === 'string' && id.length > 0 && id.length <= 200;
  const enc = encodeURIComponent, dec = decodeURIComponent;

  // 서비스 워커가 Background Fetch 결과를 어느 사진으로 넣을지 알 수 있게, 요청 주소의 # 뒤(서버로 가지 않는 부분)에 붙이는 표시.
  const TAG = 'od-thumb=';
  function tagUrl(url, {owner, id, size, month}) {
    const clean = String(url).split('#')[0];
    return `${clean}#${TAG}${enc(owner)}/${enc(size)}/${enc(month)}/${enc(id)}`;
  }
  function untag(url) {
    const hash = String(url || '').split('#')[1] || '';
    if (!hash.startsWith(TAG)) return null;
    const parts = hash.slice(TAG.length).split('/');
    if (parts.length !== 4) return null;
    let owner, size, month, id;
    try { [owner, size, month, id] = parts.map(dec); } catch { return null; }
    if (!owner || !SIZES.has(size) || !monthRe.test(month) || !idOk(id)) return null;
    return {owner, size, month, id};
  }

  // 비운 횟수(다른 탭·서비스 워커에서 비운 것도). 비우기 전에 시작한 받기·옮기기가 비운 뒤에 다시 적지 않게 한다.
  let gen = 0, line = null;
  const since = () => gen;
  try { line = new BroadcastChannel(NAME); line.onmessage = () => { gen++; }; line.unref?.(); } catch { /* 이 탭만 */ }
  // month 자리 = 묶음: od는 찍은 달, photo는 판.
  function create({origin, now = () => Date.now(), limits = {}, space = 'od'} = {}) {
    const {name: NAME, prefix: PREFIX, group: monthRe, limits: base0} = SPACES[space];
    const L = {maxAgeMs: Infinity, ...base0, ...limits};
    const split = space === 'od';
    let left = L.pruneEvery, tidying = null, moving = null, old = null, wasFull = false, seen = 0, seenBytes = 0, checked = '';
    const base = () => String(origin || root.location?.origin || 'https://od-thumb.invalid');
    const ownerPath = owner => `${PREFIX}${enc(owner)}/`;
    const keyOf = (owner, size, month, id) => `${base()}${ownerPath(owner)}${enc(size)}/${enc(month)}/${enc(id)}`;
    const valid = (owner, size, month, id) => typeof owner === 'string' && owner.length > 0 && SIZES.has(size) && monthRe.test(month || '') && idOk(id);
    function parse(url) {
      let path; try { path = new URL(url).pathname; } catch { return null; }
      if (!path.startsWith(PREFIX)) return null;
      const parts = path.slice(PREFIX.length).split('/');
      if (parts.length !== 4) return null;
      try { const [owner, size, month, id] = parts.map(dec); return {owner, size, month, id}; } catch { return null; }
    }
    const available = () => typeof caches !== 'undefined' && !!caches && typeof caches.open === 'function';
    const shelf = month => (split ? `${NAME}/${month}` : NAME);
    async function open(month) { return available() ? caches.open(shelf(month)) : null; }
    // 달로 가르기 전의 옛 통이 남아 있는지.
    const hasOld = () => (split ? old ||= caches.has(NAME) : false);
    const shelves = async () => (!available() ? [] : split ? (await caches.keys()).filter(n => n === NAME || n.startsWith(NAME + '/')) : [NAME]);
    async function monthShelves(month) { return available() ? [shelf(month), ...(await hasOld() ? [NAME] : [])] : []; }
    async function keysOf(cache) { return (await cache.keys()).map(r => ({url: typeof r === 'string' ? r : r.url, ...parse(typeof r === 'string' ? r : r.url)})); }
    function response(blob, at) {
      return new Response(blob, {headers: {'Content-Type': blob.type, 'X-OD-Bytes': String(blob.size), 'X-OD-At': String(at)}});
    }

    // 보관된 작은 그림(Blob) 또는 null. 네트워크는 쓰지 않는다.
    async function get(owner, id, size, month) {
      if (!valid(owner, size, month, id)) return null;
      try {
        if (!available()) return null;
        const key = keyOf(owner, size, month, id), was = gen, look = cacheName => caches.match(key, {cacheName}).catch(() => null);
        const hit = await look(shelf(month)) || (await hasOld() ? await look(NAME) : null);
        if (!hit) return null;
        const at = Number(hit.headers.get('X-OD-At')) || 0;
        if (now() - at > L.maxAgeMs) { await (await open(month)).delete(key); return null; }
        const blob = await hit.blob();
        // 하루에 한 번만 다시 넣어 '최근에 씀'으로 순서를 뒤로 보낸다.
        if (now() - at > L.touchMs) void write(month, key, response(blob, now()), was).catch(() => {});
        return blob;
      } catch { return null; }
    }
    // 통을 여는 사이 비웠으면 적지 않는다.
    async function write(month, key, res, was) {
      if (was !== gen) return null;
      const cache = await open(month); if (!cache) return null;
      if (was !== gen) { await caches.delete(shelf(month)); return null; } // 비운 뒤에 다시 만든 빈 통
      await cache.put(key, res); return cache;
    }
    // 그림 바이트만 넣는다. image/* 이고 크기 상한 안일 때만. 넣었으면 true. was: 그림을 받기 시작할 때의 since().
    async function put(owner, id, size, month, blob, was = gen) {
      if (!valid(owner, size, month, id)) return false;
      if (!blob || typeof blob.size !== 'number' || !/^image\//.test(blob.type || '') || blob.size <= 0 || blob.size > L.maxItemBytes) return false;
      try {
        if (!await write(month, keyOf(owner, size, month, id), response(blob, now()), was)) return false;
        seen++; seenBytes += blob.size;
        if (--left <= 0) await tidy(owner);
        return true;
      } catch (error) {
        // 기기 자리가 찼다: 한 번만 줄인다.
        if (error?.name === 'QuotaExceededError' && !wasFull) { wasFull = true; await tidy(owner, true); }
        return false;
      }
    }
    // 정리 계산은 od-thumb-tidy.js(첫 화면에 안 씀). 통을 열고 지우는 일은 여기서 준 것으로만 한다.
    const io = {L, split, NAME, names: shelves, has: n => caches.has(n), open: n => caches.open(n), drop: n => caches.delete(n), keysOf, valid, write, undo: month => caches.delete(shelf(month)), since, now};
    const tidier = async () => root.ODThumbTidy || (await import('./od-thumb-tidy.js'), root.ODThumbTidy);
    // 넣다가 하는 정리(한 번에 하나). 처음 한 번 뒤로는 상한에 한참 못 미치면 키를 읽지 않는다.
    function tidy(owner, must = false) {
      left = L.pruneEvery;
      return tidying ||= (async () => { if (must || checked !== owner || !await (await tidier()).roomy(io, seenBytes / seen)) { await prune(owner, {auto: true}); checked = owner; } })().catch(() => {}).finally(() => { tidying = null; });
    }
    // 통들에 든 이 사람 것마다 fn(키, 통). 통 하나를 마칠 때 fn들을 기다린다.
    async function walk(names, owner, fn) {
      for (const name of names) if (await caches.has(name)) { const cache = await caches.open(name); await Promise.all((await keysOf(cache)).filter(k => k.owner === owner).map(k => fn(k, cache))); }
    }
    async function moveOld() {
      if (await hasOld()) await (moving ||= tidier().then(t => t.moveOld(io)).catch(() => {}).finally(() => { moving = null; old = null; }));
    }
    // 그 달에 보관된 사진 id 묶음(크기별).
    async function monthIds(owner, size, month) {
      const out = new Set();
      try {
        await walk(await monthShelves(month), owner, k => { if (k.size === size && k.month === month) out.add(k.id); });
      } catch { /* 없는 것으로 */ }
      return out;
    }
    // 달마다 보관된 장수(Map 달 → 장수).
    // enough: 이만큼 세면 그만 센다.
    async function monthCounts(owner, size, {enough = Infinity} = {}) {
      const out = new Map(); let n = 0;
      try {
        await moveOld();
        for (const name of await shelves()) {
          await walk([name], owner, k => { if (k.size === size) { out.set(k.month, (out.get(k.month) || 0) + 1); n++; } });
          if (n >= enough) break;
        }
      } catch { /* 없는 것으로 */ }
      return out;
    }
    // 지운 사진(id 하나 또는 여럿): 모든 크기·묶음에서 지운다. 달 통은 키를 읽지 않고 지운다.
    async function remove(owner, id) {
      const ids = new Set(Array.isArray(id) ? id : [id]);
      try {
        let n = 0;
        for (const name of await shelves()) {
          const cache = await caches.open(name), month = name.slice(NAME.length + 1);
          if (month) { for (const i of ids) for (const size of SIZES) if (await cache.delete(keyOf(owner, size, month, i))) n++; }
          else await walk([name], owner, async k => { if (ids.has(k.id) && await cache.delete(k.url)) n++; });
        }
        return n;
      } catch { return 0; }
    }
    // 한 달의 최신 목록(켠 폴더만)을 받았을 때: 그 달 보관분 중 목록에 없는 것(지움·폴더 끔)을 지운다.
    async function reconcileMonth(owner, month, ids) {
      if (!monthRe.test(month || '')) return 0;
      const keep = ids instanceof Set ? ids : new Set(ids || []);
      try {
        let n = 0;
        await walk(await monthShelves(month), owner, async (k, cache) => { if (k.month === month && !keep.has(k.id) && await cache.delete(k.url)) n++; });
        return n;
      } catch { return 0; }
    }
    // 정리(다른 주인 것·상한 넘은 것). 지운 수.
    async function prune(owner, options) {
      try { await moveOld(); const got = await (await tidier()).prune(io, owner, options); left = got.left; return got.n; } catch { return 0; }
    }
    const any = async () => { try { return (await shelves()).length > 0; } catch { return false; } };
    async function count(owner) {
      try {
        let n = 0;
        await walk(await shelves(), owner, () => { n++; });
        return n;
      } catch { return 0; }
    }
    // [비우기]: 그림 사본만 통째로 지운다(서버 기록과는 무관). 옛 통부터 지워야 옮기던 쪽이 알아채고 멈춘다.
    async function clear() {
      gen++; old = null; line?.postMessage(0);
      try {
        if (split) void stopFetch();
        // 화면을 곧 떠날 수 있어 기다리지 않고 잇달아 보낸다. 그사이 생긴 통은 한 번 더 본다.
        const wipe = async () => (await Promise.all((await shelves()).map(name => caches.delete(name)))).some(Boolean);
        const [first, rest] = await Promise.all([available() && caches.delete(NAME), split && wipe()]);
        return (split && await wipe()) || first || rest;
      } catch { return false; }
    }
    // 앱이 가려질 때 넘긴 뒤쪽 받기(Background Fetch)도 거둔다: 비운 뒤에 끝나 다시 적히지 않게.
    async function stopFetch() {
      try { const bg = (await root.navigator.serviceWorker.getRegistration()).backgroundFetch; for (const id of await bg.getIds()) if (id.startsWith('od-thumb-')) (await bg.get(id))?.abort(); } catch { /* 없음 */ }
    }
    return Object.freeze({get, put, monthIds, monthCounts, remove, reconcileMonth, prune, any, count, clear, since, available, keyOf, limits: L});
  }

  // 로그아웃·다른 사람으로 바뀜: 두 칸의 사본을 모두 지운다. 부르는 곳은 늘 불러오는 loader-v2.js 한 곳(어느 화면을 열었든).
  const clearAll = () => Promise.all(Object.keys(SPACES).map(space => create({space}).clear()));
  root.ODThumbCache = Object.freeze({clearAll, NAME, PREFIX, LIMITS, SPACES, SIZES, create, tagUrl, untag});
})(typeof self !== 'undefined' ? self : globalThis);
