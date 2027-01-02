// OD-폰보관: 원드라이브 작은 그림 사본을 이 브라우저의 Cache Storage에 보관한다('기기 저장 금지'의 예외 둘 — 범위·상한·까닭은 docs/design-decisions.md "OD-폰보관").
// - 이 파일만 Cache Storage를 쓴다(Browser storage audit). 그림 바이트만 두고 주소·토큰·파일 이름은 넣지 않는다. 언제 지워져도 다시 받는다.
// - 키는 /__od-thumb/v1/주인/크기/달/사진 id(가짜 주소). 칸 둘: od = 원드라이브 작은 그림(달마다 통 하나), photo = 옷장·식물 작은 사본(달 자리에 판, 30일).
// - 상한을 넘으면 오래 안 쓴 것부터 지운다(쓸 때 하루에 한 번 다시 넣어 순서를 뒤로 보낸다). 미리 받기는 prefetchMax장까지만.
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

  let wiped = 0; // photo 칸을 비운 횟수: 비우기 전에 넣기 시작한 그림이 비운 뒤에 다시 남지 않게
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
        const cache = await open(month); if (!cache) return null;
        const key = keyOf(owner, size, month, id);
        const hit = await cache.match(key) || (await hasOld() ? await (await caches.open(NAME)).match(key) : null);
        if (!hit) return null;
        const at = Number(hit.headers.get('X-OD-At')) || 0;
        if (now() - at > L.maxAgeMs) { await cache.delete(key); return null; }
        const blob = await hit.blob();
        // 하루에 한 번만 다시 넣어 '최근에 씀'으로 순서를 뒤로 보낸다(오래 안 쓴 것부터 지우기 위해).
        if (now() - at > L.touchMs) cache.put(key, response(blob, now())).catch(() => {});
        return blob;
      } catch { return null; }
    }
    // 그림 바이트만 넣는다. image/* 이고 크기 상한 안일 때만. 넣었으면 true.
    async function put(owner, id, size, month, blob) {
      if (!valid(owner, size, month, id)) return false;
      if (!blob || typeof blob.size !== 'number' || !/^image\//.test(blob.type || '') || blob.size <= 0 || blob.size > L.maxItemBytes) return false;
      const was = wiped;
      try {
        const cache = await open(month); if (!cache || (space === 'photo' && was !== wiped)) return false;
        await cache.put(keyOf(owner, size, month, id), response(blob, now()));
        seen++; seenBytes += blob.size;
        if (--left <= 0) await tidy(owner);
        return true;
      } catch (error) {
        // 기기 자리가 찼다: 한 번만 줄인다.
        if (error?.name === 'QuotaExceededError' && !wasFull) { wasFull = true; await tidy(owner, true); }
        return false;
      }
    }
    // 넣다가 하는 정리(한 번에 하나). 키 읽기는 장수에 비례하므로, 처음 한 번(다른 사람 사본 치우기) 뒤로는 상한의 80%에 못 미친 것이 확실하면 읽지 않는다.
    function tidy(owner, must = false) {
      left = L.pruneEvery;
      return tidying ||= (async () => { if (must || checked !== owner || !await roomy()) { await prune(owner, {auto: true}); checked = owner; } })().finally(() => { tidying = null; });
    }
    async function roomy() {
      const e = split && seen ? await roomNow() : null;
      return !!e && e.usage < 0.8 * Math.min(L.maxBytes, e.free) && e.usage / (seenBytes / seen) < 0.8 * L.maxEntries;
    }
    // 이 사이트가 쓰는 양과 기기에 남은 자리. 모르면 null.
    async function roomNow() {
      try { const {quota, usage} = await root.navigator.storage.estimate(); return quota > 0 && usage >= 0 ? {usage, free: Math.max(0, quota - usage)} : null; } catch { return null; }
    }
    // 보이는 칸의 찾기·그리기가 먼저.
    const rest = () => new Promise(done => (typeof root.requestIdleCallback === 'function' ? root.requestIdleCallback(done, {timeout: 1000}) : done()));
    // 통들에 든 이 사람 것마다 fn(키, 통). 통 하나를 마칠 때 fn들을 기다린다.
    async function walk(names, owner, fn) {
      for (const name of names) { const cache = await caches.open(name); await Promise.all((await keysOf(cache)).filter(k => k.owner === owner).map(k => fn(k, cache))); }
    }
    // 옛 통에 든 것을 달 통으로 옮긴다(다시 받지 않는다). 중간에 닫히면 남은 것은 다음에.
    async function moveOld() {
      if (!await hasOld()) return;
      await (moving ||= (async () => {
        const from = await caches.open(NAME), all = await keysOf(from);
        while (all.length) {
          await rest();
          for (const k of all.splice(0, 20)) {
            const hit = k.owner && valid(k.owner, k.size, k.month, k.id) ? await from.match(k.url) : null;
            if (hit) { const to = await open(k.month); if (!await to.match(k.url)) await to.put(k.url, hit); }
            await from.delete(k.url);
          }
        }
        await caches.delete(NAME); old = Promise.resolve(false);
      })().finally(() => { moving = null; }));
    }
    // 그 달에 보관된 사진 id 묶음(크기별).
    async function monthIds(owner, size, month) {
      const out = new Set();
      try {
        await walk(await monthShelves(month), owner, k => { if (k.size === size && k.month === month) out.add(k.id); });
      } catch { /* 없는 것으로 */ }
      return out;
    }
    // 달마다 보관된 장수(Map 달 → 장수). 달마다 monthIds를 부르면 그때마다 모든 키를 읽으므로 한 번에 센다.
    // enough: 이만큼 세면 그만 센다.
    async function monthCounts(owner, size, {enough = Infinity} = {}) {
      const out = new Map(); let n = 0;
      try {
        await moveOld().catch(() => {});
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
    // 정리: 다른 주인(로그인한 사람이 바뀜)·알 수 없는 키를 지우고, 장수 상한을 넘으면 오래된 것부터 지운다.
    // full이면 나이와 바이트 합계도 본다. 바이트는 통마다 머리글 셋으로 어림한다.
    // auto(넣다가 하는 정리): 넘었으면 상한의 5%를 더 비워 다음 정리를 미룬다. od는 바이트도 본다.
    async function prune(owner, {full = false, auto = false} = {}) {
      try {
        await moveOld().catch(() => {});
        const list = [], drop = async (cache, keys) => (await Promise.all(keys.map(k => cache.delete(k.url)))).filter(Boolean).length;
        const head = async (cache, k) => { const h = (await cache.match(k.url))?.headers; return {at: Number(h?.get('X-OD-At')) || 0, bytes: Number(h?.get('X-OD-Bytes')) || 0}; };
        let n = 0, total = 0, bytes = 0;
        for (const name of await shelves()) {
          if (auto) await rest();
          const cache = await caches.open(name);
          let all; try { all = await keysOf(cache); } catch (error) { if (error?.name === 'AbortError') await caches.delete(name); continue; } // 키를 읽을 수 없을 만큼 큰 통
          let mine = all.filter(k => k.owner === owner && valid(k.owner, k.size, k.month, k.id));
          if (mine.length < all.length) { const ok = new Set(mine); n += await drop(cache, all.filter(k => !ok.has(k))); }
          if (full && L.maxAgeMs < Infinity) {
            const stale = new Set(); for (const k of mine) if (now() - (await head(cache, k)).at > L.maxAgeMs) stale.add(k);
            n += await drop(cache, [...stale]); mine = mine.filter(k => !stale.has(k));
          }
          if (!mine.length) { if (name !== NAME) await caches.delete(name); continue; }
          const look = await Promise.all([...new Set([0, mine.length >> 1, mine.length - 1])].map(i => head(cache, mine[i])));
          total += mine.length; bytes += look.reduce((a, x) => a + x.bytes, 0) / look.length * mine.length;
          list.push({name, cache, keys: mine, at: look[0].at});
        }
        let cap = L.maxEntries;
        if (bytes && (full || (auto && split))) cap = Math.min(cap, Math.floor(await room(bytes) / (bytes / total)));
        let over = total - cap;
        if (over > 0 && auto) over += Math.floor(cap / 20);
        left = Math.max(L.pruneEvery, -over, auto ? Math.floor(cap / 20) : 0);
        // cache.keys()는 넣은 순서(다시 넣으면 뒤로) = 통 안에서 오래 안 쓴 것이 앞. 통끼리는 맨 앞 것의 시각을 견준다.
        const step = Math.max(1, Math.floor(over / 50));
        while (over > 0 && list.length) {
          if (auto) await rest();
          const s = list.reduce((a, x) => (x.at < a.at ? x : a)), gone = s.keys.splice(0, Math.min(step, over));
          n += await drop(s.cache, gone); over -= gone.length;
          if (!s.keys.length) { list.splice(list.indexOf(s), 1); if (s.name !== NAME) await caches.delete(s.name); } else if (list.length > 1) s.at = (await head(s.cache, s.keys[0])).at;
        }
        return n;
      } catch { return 0; }
    }
    // 쓸 수 있는 바이트: 상한과 '지금 쓰는 것 + 기기에 남은 자리'의 절반 가운데 작은 쪽. 남은 자리를 모르면 상한.
    async function room(bytes) {
      const e = split ? await roomNow() : null;
      return e ? Math.min(L.maxBytes, (bytes + e.free) / 2) : L.maxBytes;
    }
    const any = async () => { try { return (await shelves()).length > 0; } catch { return false; } };
    async function count(owner) {
      try {
        let n = 0;
        await walk(await shelves(), owner, () => { n++; });
        return n;
      } catch { return 0; }
    }
    // [비우기]: 그림 사본만 통째로 지운다(서버 기록과는 무관).
    async function clear() {
      if (space === 'photo') wiped++;
      try { return (await Promise.all((await shelves()).map(name => caches.delete(name)))).some(Boolean); } catch { return false; }
    }
    return Object.freeze({get, put, monthIds, monthCounts, remove, reconcileMonth, prune, any, count, clear, available, keyOf, limits: L});
  }

  // 로그아웃·다른 사람으로 바뀜: 옷장·식물 작은 사본을 모두 지운다. 부르는 곳은 늘 불러오는 loader-v2.js 한 곳(사진 화면을 연 적이 없어도). 원드라이브 칸은 그대로.
  const clearPhotos = () => create({space: 'photo'}).clear();
  root.ODThumbCache = Object.freeze({clearPhotos, NAME, PREFIX, LIMITS, SPACES, SIZES, create, tagUrl, untag});
})(typeof self !== 'undefined' ? self : globalThis);
