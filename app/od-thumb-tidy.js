// OD-폰보관: 사본 통의 정리(상한·옮기기) 계산. 첫 화면에 쓰지 않아 od-thumb-cache.js에서 떼었다(정리할 때 그 파일이 부른다).
// 저장소에는 직접 닿지 않는다: 통 열기·지우기·적기는 od-thumb-cache.js가 준 io로만 한다(저장소를 쓰는 파일은 그 하나 그대로).
// 화면(import)과 서비스 워커(importScripts) 양쪽에서 읽으므로 export 없이 self.ODThumbTidy에 얹는다.
// io: {L 상한, split 달마다 통 하나인가, NAME 옛 통 이름, names() 있는 통들, has(통), open(통), drop(통), keysOf(통 손잡이), valid(…), write(달, 키, 답, was), undo(달) 그 달 통 지우기, since(), now()}
(function (root) {
  'use strict';
  // 이 사이트가 쓰는 양과 기기에 남은 자리. 모르면 null.
  async function roomNow() {
    try { const {quota, usage} = await root.navigator.storage.estimate(); return quota > 0 && usage >= 0 ? {usage, free: Math.max(0, quota - usage)} : null; } catch { return null; }
  }
  // 보이는 칸의 찾기·그리기가 먼저.
  const rest = () => new Promise(done => (typeof root.requestIdleCallback === 'function' ? root.requestIdleCallback(done, {timeout: 1000}) : done()));
  // 키를 읽지 않고도 상한의 80%에 못 미친 것이 확실한가(avg: 이번에 넣은 그림의 평균 크기).
  async function roomy({L, split}, avg) {
    const e = split && avg > 0 ? await roomNow() : null;
    return !!e && e.usage < 0.8 * Math.min(L.maxBytes, e.free) && e.usage / avg < 0.8 * L.maxEntries;
  }
  // 쓸 수 있는 바이트: 상한과 '지금 쓰는 것 + 기기에 남은 자리'의 절반 가운데 작은 쪽. 남은 자리를 모르면 상한.
  async function room({L, split}, bytes) {
    const e = split ? await roomNow() : null;
    return e ? Math.min(L.maxBytes, (bytes + e.free) / 2) : L.maxBytes;
  }
  // 옛 통 하나에 든 것을 달 통으로 옮긴다(다시 받지 않는다). 중간에 닫히면 남은 것은 다음에.
  // 옛 통이 없어졌으면 누가(다른 탭도) 비운 것이다 — clear는 옛 통부터 지운다. 그때는 방금 적은 달 통까지 지우고 멈춘다.
  async function moveOld({NAME, has, open, drop, keysOf, valid, write, undo, since}) {
    const was = since(), gone = async () => !await has(NAME) || was !== since();
    if (await gone()) return;
    const from = await open(NAME), all = await keysOf(from);
    while (all.length) {
      await rest();
      for (const k of all.splice(0, 20)) {
        const hit = k.owner && valid(k.owner, k.size, k.month, k.id) ? await from.match(k.url) : null;
        if (await gone()) return;
        if (hit) { await write(k.month, k.url, hit, was); if (await gone()) { await undo(k.month); return; } }
        await from.delete(k.url);
      }
    }
    await drop(NAME);
  }
  // 정리: 다른 주인(로그인한 사람이 바뀜)·알 수 없는 키를 지우고, 장수 상한을 넘으면 오래된 것부터 지운다. 돌려주는 값: {n 지운 수, left 다음 정리까지 넣을 장수}.
  // full이면 나이와 바이트 합계도 본다. 바이트는 통마다 머리글 셋으로 어림한다.
  // auto(넣다가 하는 정리): 넘었으면 상한의 5%를 더 비워 다음 정리를 미룬다. od는 바이트도 본다.
  async function prune(io, owner, {full = false, auto = false} = {}) {
    const {L, split, NAME, names, has, open, drop, keysOf, valid, now} = io;
    const list = [], cut = async (cache, keys) => (await Promise.all(keys.map(k => cache.delete(k.url)))).filter(Boolean).length;
    const head = async (cache, k) => { const h = (await cache.match(k.url))?.headers; return {at: Number(h?.get('X-OD-At')) || 0, bytes: Number(h?.get('X-OD-Bytes')) || 0}; };
    let n = 0, total = 0, bytes = 0;
    for (const name of await names()) {
      if (auto) await rest();
      if (!await has(name)) continue;
      const cache = await open(name);
      let all; try { all = await keysOf(cache); } catch (error) { if (error?.name === 'AbortError') await drop(name); continue; } // 키를 읽을 수 없을 만큼 큰 통
      let mine = all.filter(k => k.owner === owner && valid(k.owner, k.size, k.month, k.id));
      if (mine.length < all.length) { const ok = new Set(mine); n += await cut(cache, all.filter(k => !ok.has(k))); }
      if (full && L.maxAgeMs < Infinity) {
        const stale = new Set(); for (const k of mine) if (now() - (await head(cache, k)).at > L.maxAgeMs) stale.add(k);
        n += await cut(cache, [...stale]); mine = mine.filter(k => !stale.has(k));
      }
      if (!mine.length) { if (name !== NAME) await drop(name); continue; }
      const look = await Promise.all([...new Set([0, mine.length >> 1, mine.length - 1])].map(i => head(cache, mine[i])));
      total += mine.length; bytes += look.reduce((a, x) => a + x.bytes, 0) / look.length * mine.length;
      list.push({name, cache, keys: mine, at: look[0].at});
    }
    let cap = L.maxEntries;
    if (bytes && (full || (auto && split))) cap = Math.min(cap, Math.floor(await room(io, bytes) / (bytes / total)));
    let over = total - cap;
    if (over > 0 && auto) over += Math.floor(cap / 20);
    const left = Math.max(L.pruneEvery, -over, auto ? Math.floor(cap / 20) : 0);
    // 키는 넣은 순서(다시 넣으면 뒤로) = 통 안에서 오래 안 쓴 것이 앞. 통끼리는 맨 앞 것의 시각을 견줘 가장 오래된 통부터 조금씩.
    const step = Math.max(1, Math.floor(over / 50));
    while (over > 0 && list.length) {
      if (auto) await rest();
      const s = list.reduce((a, x) => (x.at < a.at ? x : a)), old = s.keys.splice(0, Math.min(step, over));
      n += await cut(s.cache, old); over -= old.length;
      if (!s.keys.length) { list.splice(list.indexOf(s), 1); if (s.name !== NAME) await drop(s.name); } else if (list.length > 1) s.at = (await head(s.cache, s.keys[0])).at;
    }
    return {n, left};
  }
  root.ODThumbTidy = Object.freeze({roomy, moveOld, prune});
})(typeof self !== 'undefined' ? self : globalThis);
// ---------- od-thumb-cache.js 함수 설명(첫 화면 무게 때문에 여기 둔다) ----------
// 키: 키는 /__od-thumb/v1/주인/크기/달/사진 id(가짜 주소). 칸 둘: od = 원드라이브 작은 그림(달마다 통 하나), photo = 옷장·식물 작은 사본(달 자리에 판, 30일).
// tagUrl: 서비스 워커가 Background Fetch 결과를 어느 사진으로 넣을지 알 수 있게, 요청 주소의 # 뒤(서버로 가지 않는 부분)에 붙이는 표시.
// since: 비운 횟수(다른 탭·서비스 워커에서 비운 것도). 비우기 전에 시작한 받기·옮기기가 비운 뒤에 다시 적지 않게 한다.
// create: month 자리 = 묶음: od는 찍은 달, photo는 판.
// hasOld: 달로 가르기 전의 옛 통이 남아 있는지.
// get(다시 넣기): 하루에 한 번만 다시 넣어 '최근에 씀'으로 순서를 뒤로 보낸다.
// put: 그림 바이트만 넣는다. image/* 이고 크기 상한 안일 때만. 넣었으면 true. was: 그림을 받기 시작할 때의 since().
// io: 정리 계산은 od-thumb-tidy.js(첫 화면에 안 씀). 통을 열고 지우는 일은 여기서 준 것으로만 한다.
// tidy: 넣다가 하는 정리(한 번에 하나). 처음 한 번 뒤로는 상한에 한참 못 미치면 키를 읽지 않는다.
// walk: 통들에 든 이 사람 것마다 fn(키, 통). 통 하나를 마칠 때 fn들을 기다린다.
// monthIds: 그 달에 보관된 사진 id 묶음(크기별).
// monthCounts: 달마다 보관된 장수(Map 달 → 장수).
// monthCounts: enough: 이만큼 세면 그만 센다.
// remove: 지운 사진(id 하나 또는 여럿): 모든 크기·묶음에서 지운다. 달 통은 키를 읽지 않고 지운다.
// reconcileMonth: 한 달의 최신 목록(켠 폴더만)을 받았을 때: 그 달 보관분 중 목록에 없는 것(지움·폴더 끔)을 지운다.
// prune: 정리(다른 주인 것·상한 넘은 것). 지운 수.
// stopFetch: 앱이 가려질 때 넘긴 뒤쪽 받기(Background Fetch)도 거둔다: 비운 뒤에 끝나 다시 적히지 않게.
