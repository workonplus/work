// PHOTOFIND(사용자 12/20 "키워드 검색 시 줄을 내려서 옛날로 가는게 안되는 듯"): 사진 찾기 결과를 끝까지 이어 받는 차례 계산(순수 모듈, 시험이 그대로 읽는다).
// 원인: 서버 찾기(app_photo_find)는 한 번에 2000장까지만 주는데 화면은 물음마다 한 번만 물었다 → 2000장 뒤의 옛 사진은 갈 길이 없었다.
// 고침(DB 그대로): 서버 답은 찍은 날 내림차순(날짜 없음은 맨 끝)이라, 다음 물음은 끝 날짜(p_to)를 마지막으로 받은 날로 넘긴다.
// - 마지막 날은 다음 답에 다시 오므로(p_to는 그날 포함) 같은 날에 걸친 사진이 빠지지 않고, 겹친 것은 열쇠로 한 번만 센다.
// - 하루에 2000장이 넘어 그날을 넘어갈 수 없으면 그날 줄을 표에서 열쇠 차례로 모두 읽는다(dayKeys).
// - p_to를 넘기면 서버가 날짜 없는 사진을 빼므로, 날짜 있는 것을 다 받은 뒤 따로 읽는다(dayKeys null). 기간을 정한 찾기에서는 원래 없다.
// - 비슷한 말 물음(여럿)은 저마다 걷고, '모두가 지나간 날(to)'보다 새 날만 차례가 정해진 것으로 본다 → 뒤늦게 사이에 끼지 않는다.
import {mergeFound} from './photo-find-query.mjs';

const idOf = x => `${x.source}\u0000${x.key}`;
export function dayBefore(day) {
  const t = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(t) ? new Date(t - 86400000).toISOString().slice(0, 10) : null;
}
// queries = findQueries 답. find(물음) = 서버 한 번 찾기, dayKeys(물음, 날|null) = 그날(또는 날짜 없음) 사진 열쇠 모두([{s,k,d,w}]).
export function createFindWalk(queries, {find, dayKeys}) {
  const seen = new Map();
  // to = 다음 물음의 끝 날짜 — got이면 to보다 새 날은 다 받았다. none = 날짜 있는 것은 다 받아 날짜 없는 것만 남음.
  const lanes = (queries || []).map(q => ({q, to:q.p_to, none:false, done:false, got:false}));
  let sorted = [], dirty = false;
  const add = items => {
    let last = null;
    for (const x of mergeFound([{items}], {limit:Infinity}).list) { const id = idOf(x); if (!seen.has(id)) { seen.set(id, x); dirty = true; } last = x; }
    return last;
  };
  async function step(lane) {
    if (lane.none) { add(await dayKeys(lane.q, null)); lane.done = true; return; }
    const a = await find({...lane.q, p_to:lane.to}), items = Array.isArray(a?.items) ? a.items : [];
    const last = add(items), first = items[0]?.d ? String(items[0].d).slice(0, 10) : null;
    lane.got = true;
    const dated = () => { if (lane.q.p_from || lane.q.p_to) lane.done = true; else lane.none = true; };
    if (a?.more !== true || !last) { if (lane.to === lane.q.p_to) lane.done = true; else dated(); return; }
    if (!last.day) { dated(); return; } // 날짜 있는 것은 이 답에 다 있다
    if (first !== last.day) { lane.to = last.day; return; }
    add(await dayKeys(lane.q, last.day)); // 답이 통째로 하루 — 그날 나머지를 모두 읽고 그 앞날로
    lane.to = dayBefore(last.day);
    if (!lane.to || (lane.q.p_from && lane.to < lane.q.p_from)) dated();
  }
  return {
    done:() => lanes.every(x => x.done),
    // 한 걸음: 덜 끝난 물음마다 한 번. 친 글 물음(맨 앞)이나 이미 받던 물음이 실패하면 던진다(다시 부르면 그 자리부터).
    // 비슷한 말 물음이 처음부터 실패하면 그 물음만 그만둔다(친 글 결과는 그대로).
    async step() {
      const live = lanes.filter(x => !x.done);
      const res = await Promise.allSettled(live.map(step));
      let bad = null;
      res.forEach((r, i) => {
        if (r.status !== 'rejected') return;
        if (live[i] !== lanes[0] && !live[i].got) live[i].done = true; else bad ||= r;
      });
      if (bad) throw bad.reason;
    },
    // 지금까지 찾은 것(찍은 날 최신순, 날짜 없음은 맨 끝).
    list() {
      if (dirty) { sorted = [...seen.values()].sort((a, b) => (a.day ? 0 : 1) - (b.day ? 0 : 1) || String(b.day || '').localeCompare(String(a.day || '')) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)); dirty = false; }
      return sorted;
    },
    // 차례가 정해진 앞부분의 길이(그 뒤는 다른 물음 답이 사이에 낄 수 있다).
    ready() {
      const live = lanes.filter(x => !x.done);
      if (!live.length) return this.list().length;
      if (live.some(x => !x.got)) return 0;
      const ok = day => !!day && live.every(x => x.none || day > x.to);
      const list = this.list();
      let lo = 0, hi = list.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (ok(list[mid].day)) lo = mid + 1; else hi = mid; }
      return lo;
    },
  };
}
// 다음에 받을 묶음의 끝 자리: at부터 size장 넘게, 하루를 쪼개지 않는다(같은 날 사진은 한 번에 — 나중에 사이로 끼지 않게).
export function chunkEnd(list, at, ready, size) {
  let end = Math.min(ready, at + size);
  while (end > at && end < ready && list[end].day && list[end].day === list[end - 1].day) end++;
  return end;
}
// 달별 장수(오른쪽 날짜 막대).
export function monthsOf(list) {
  const out = {};
  for (const x of list) if (x.day) out[x.day.slice(0, 7)] = (out[x.day.slice(0, 7)] || 0) + 1;
  return out;
}

// 찾기 하나의 결과 목록: 열쇠는 뒤에서 끝까지 걷고(sweep — 모두 찾은 수·날짜 막대), 사진 칸은 내려가는 만큼 묶음(chunk)으로 받는다.
// fetch(열쇠 목록) = 사진 칸 [{source, key, day, …}], usable(열쇠) = 이 화면이 받을 수 있는 사진인가.
// order: 'desc' 찍은 날 최근 먼저, 'asc' 오래된 먼저(열쇠를 다 받은 뒤 거꾸로), 'all' 날짜가 아닌 기준(모두 받은 뒤 화면이 정렬).
// cache = 앞서 받은 칸(같은 찾기를 다시 물을 때 이어 씀). onWalk = 열쇠가 늘 때마다.
export const FIND_CHUNK = 200;
const PARALLEL = 4;
export function createFound({queries, find, dayKeys, fetch, usable = () => true, order = 'desc', chunk = FIND_CHUNK, cache = new Map(), onWalk = () => {}}) {
  const walk = createFindWalk(queries, {find, dayKeys});
  let at = 0, stepping = null, all = [], allFor = null, ready = 0, readyDone = false, keySet = new Set(), noneSet = new Set(), descSet = new Set(), wordSet = new Set();
  const refresh = () => {
    const list = walk.list(), r = walk.ready(), done = walk.done();
    if (allFor === list && readyDone === done && ready === r) return;
    all = list.filter(usable); allFor = list; ready = r; readyDone = done;
    keySet = new Set(list.map(idOf)); descSet = new Set(list.filter(x => x.why === 'desc').map(idOf)); wordSet = new Set([...keySet].filter(k => !descSet.has(k))); noneSet = new Set(list.filter(x => !x.day).map(idOf));
    if (order === 'asc' && done) all = [...all.filter(x => x.day).reverse(), ...all.filter(x => !x.day)];
  };
  // 차례가 정해진, 받을 수 있는 열쇠.
  const line = () => { refresh(); return walk.done() ? all : order !== 'desc' ? [] : allFor.slice(0, ready).filter(usable); };
  const step = () => (stepping ||= walk.step().finally(() => { stepping = null; }).then(() => onWalk()));
  const passed = (day, until) => !!day && (order === 'asc' ? day.slice(0, until.length) >= until : day.slice(0, until.length) <= until);
  const me = {
    items:[], failed:null, loading:null, done:false, cache,
    front:undefined, // 여기까지(그날 포함) 빠짐없이 받음. undefined = 아직, null = 끝까지, '' = 날짜 있는 것은 다
    dated:order !== 'all', order,
    // descKeys = 설명으로만 걸린 사진, wordKeys = 나머지.
    keys:() => { refresh(); return keySet; }, descKeys:() => { refresh(); return descSet; }, wordKeys:() => { refresh(); return wordSet; }, noneKeys:() => { refresh(); return noneSet; },
    walked:() => walk.done(),
    // 아직 칸을 받지 않은 열쇠 수.
    rest:() => { refresh(); return Math.max(0, all.length - at); },
    sources:() => { refresh(); return new Set(all.map(x => x.source)).size; },
    months:() => { refresh(); return monthsOf(all); },
    async sweep() { try { while (!walk.done()) await step(); } catch { /* 내려가다 만나면 그때 more가 알린다 */ } },
    // 다음 묶음. until('YYYY-MM' 또는 'YYYY-MM-DD') = 그 달·날이 보일 때까지 한 번에('' = 날짜 있는 것 끝까지, null = 모두). 답: 칸이 늘었나.
    more({until} = {}) {
      if (me.loading) return until === undefined ? me.loading : me.loading.then(() => me.more({until}));
      if (me.done) return Promise.resolve(false);
      me.failed = null;
      const size = at ? chunk * 2 : chunk; // 첫 묶음은 빨리, 그 뒤는 두 배(그리는 횟수를 줄임)
      me.loading = (async () => {
        try {
          const enough = l => (until === undefined ? l.length > at + size : until ? l.some(x => passed(x.day, until)) : false);
          while (!walk.done() && !enough(line())) await step();
          const l = line();
          const hit = until ? l.findIndex(x => passed(x.day, until) || !x.day) : -1;
          const end = order === 'all' || until === null || (until !== undefined && hit < 0) ? l.length : chunkEnd(l, Math.max(at, hit), l.length, size);
          const part = l.slice(at, end), want = part.filter(x => !cache.has(idOf(x))), jobs = [];
          for (let i = 0; i < want.length; i += chunk) jobs.push(want.slice(i, i + chunk));
          await Promise.all(Array.from({length:Math.min(PARALLEL, jobs.length)}, async () => {
            while (jobs.length) for (const it of await fetch(jobs.shift())) cache.set(idOf(it), it);
          }));
          me.items = [...me.items, ...part.map(x => cache.get(idOf(x))).filter(Boolean)];
          at = end; me.done = walk.done() && at >= line().length;
          me.front = me.done ? null : part.length ? part.at(-1).day || '' : me.front;
          return true;
        } catch (error) { me.failed = {error}; return false; }
        finally { me.loading = null; }
      })();
      return me.loading;
    },
  };
  return me;
}
