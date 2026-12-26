// FOLDER147(2026-12-26 사용자 요청, 이슈 4226): 이 폰 → 클라우드로 많은 파일·폴더째를 폰 앱 '뒤에서 올리기'에 나눠 맡긴 '한 무리'의 계산.
//   앱은 한 묶음에 PUT_MAX(200)개까지 받는다. 한 번에 고른 것(폴더 하나·파일 여러 개)을 200개씩 나눠 맡기고, 전송 줄·끝 알림·옮기기 원본은 무리 하나로 다룬다.
//   앱에 한꺼번에 맡겨 두는 것은 PUT_LIVE묶음까지 — 끝난 묶음만큼 다음을 맡긴다(버리거나 막지 않음).
// 옮기기의 안전(원본을 잃는 길 없음):
//   여러 묶음으로 나뉜 폴더째 옮기기는 앱에 '복사(mode copy) + whole' 표시로 맡긴다. 앱은 복사 묶음에 올린 원본 목록(moved)을 싣지 않으므로,
//   화면이 이 무리를 잊어도(앱을 닫았다 엶·새로 고침) 한 묶음의 원본만 치우는 길이 없다 — 남은 묶음은 '원본은 모두 그대로'로 끝난다(putDoneText).
//   원본을 휴지통으로 보낼 목록(take)은 이 화면이 살아 있고, 모든 묶음이 끝났고, 올린 수가 처음 맡긴 전체 수와 같을 때만 나온다.
//   한 묶음에 다 들어가는 폴더는 앱의 whole 규칙 그대로(하나라도 못 올리면 앱이 moved를 비운다).
// 화면·앱·저장소를 직접 부르지 않는다(put·puts·seen을 넘겨받음 — tests/files-put-groups.test.mjs). 이 탭 메모리만, 기기 저장 없음.
import {putMerge, PUT_LIVE} from './back-put-model.mjs';

const wait0 = ms => new Promise(r => setTimeout(r, ms));
const BUSY_TRIES = 6, BUSY_MS = 500;

// put({mode, whole, items}) → {ok, id, error}, puts() = 앱이 알려 준 묶음들, seen(id) = 앱 기록 지움, ready() = 앱에 다시 묻기, alive() = 이 화면이 아직 그 사람 것인가.
export function createPutGroups({put, puts, seen, ready = async () => true, alive = () => true, wait = wait0, live = PUT_LIVE}) {
  const groups = new Set(), byId = new Map();
  const jobOf = id => puts().find(j => j.id === id);
  const known = (g, id) => g.ended.get(id) || jobOf(id);
  const sizeOf = items => items.reduce((n, x) => n + x.size, 0);
  const restOf = g => g.rest.reduce((n, c) => n + c.length, 0);

  // 맡기고 답을 못 받음(timeout): 앱은 이미 받았을 수 있다. 같은 것을 또 맡겨 두 벌이 되지 않게, 먼저 앱에 물어 방금 새로 생긴 같은 모양의 묶음이면 그것으로 친다.
  async function adopt(g, items, before) {
    try { await ready(); } catch { return ''; }
    const size = sizeOf(items);
    return puts().find(j => !before.has(j.id) && !byId.has(j.id) && j.total === items.length && j.size === size && j.mode === g.wire.mode && !!j.whole === g.wire.whole)?.id || '';
  }
  async function one(g, items) {
    for (let i = 0; ; i++) {
      const before = new Set(puts().map(j => j.id));
      const r = await put({...g.wire, items});
      if (r?.ok) return {id: r.id, error: ''};
      if (r?.error === 'timeout') { const id = await adopt(g, items, before); return {id, error: id ? '' : 'timeout'}; }
      // 앱 다리가 다른 것을 넘기는 중이면 잠깐 기다렸다가(요청을 겹치지 않음).
      if (r?.error === 'busy' && i < BUSY_TRIES && alive() && groups.has(g)) { await wait(BUSY_MS); continue; }
      return {id: '', error: r?.error || 'failed'};
    }
  }
  const stopped = g => [...g.ids.keys()].some(id => known(g, id)?.state === 'stopped');
  const running = g => [...g.ids.keys()].filter(id => !g.ended.has(id)).length;
  // 다음 묶음 맡기기: 앱에 PUT_LIVE묶음까지. 멈춘 묶음(인터넷·로그인)이 있으면 더 맡기지 않고, 거절되면(blocked) 사람이 [다시]를 누를 때까지 둔다.
  async function feed(g) {
    if (g.feeding || g.blocked || !groups.has(g)) return;
    g.feeding = true;
    try {
      while (g.rest.length && alive() && groups.has(g) && !stopped(g) && running(g) < live) {
        const items = g.rest[0], r = await one(g, items);
        if (!groups.has(g)) return;
        if (!r.id) { g.blocked = r.error; break; }
        g.rest.shift();
        g.ids.set(r.id, {n: items.length, size: sizeOf(items)});
        byId.set(r.id, g);
        keep(g, jobOf(r.id));
      }
    } finally { g.feeding = false; }
  }
  // 끝난 묶음은 그 결과를 무리에 적어 둔다(앱이 새 묶음 20개만 알려 줘도 잊지 않게). 자리가 모자란 큰 무리는 앱 기록을 바로 지운다.
  function keep(g, job) {
    if (!job || job.state !== 'done' || g.ended.has(job.id)) return;
    g.ended.set(job.id, job);
    if (g.count > live) seen(job.id);
  }

  return {
    // chunks = putChunks 결과, tree = 폴더째. 답 {ok, group, error}: 첫 묶음부터 못 맡겼으면 ok:false(앱에 남은 것 없음 — 부른 곳이 지금 길로).
    async start({mode, tree = false, chunks}) {
      const count = chunks.length, items = chunks.flat();
      const wire = !tree ? {mode, whole: false} : mode === 'move' && count > 1 ? {mode: 'copy', whole: true} : {mode, whole: mode === 'move'};
      const g = {mode, tree, wire, count, items, total: items.length, size: sizeOf(items), rest: [...chunks], ids: new Map(), ended: new Map(), taken: new Set(), dropped: 0, blocked: '', feeding: false, told: ''};
      groups.add(g);
      await feed(g);
      if (!g.ids.size) { groups.delete(g); return {ok: false, group: null, error: g.blocked || 'failed'}; }
      return {ok: true, group: g, error: g.blocked};
    },
    of: id => byId.get(id) || null,
    list: () => [...groups],
    rest: restOf,
    // 앱이 묶음 상태를 알릴 때마다. 답 = 그 묶음의 무리(없으면 null — 이 화면이 모르는 묶음).
    async note(job) {
      const g = byId.get(job?.id);
      if (!g) return null;
      keep(g, job);
      await feed(g);
      return g;
    },
    // 앱이 받지 않은 남은 것을 사람이 그만둠: 못 올린 것으로 센다(폴더째 옮기기는 원본을 모두 둔다).
    drop(g) { g.dropped += restOf(g); g.rest = []; g.blocked = ''; g.told = ''; },
    async retry(g) { if (!groups.has(g)) return; g.blocked = ''; g.told = ''; await feed(g); },
    // 앱에 다시 물은 뒤(ready): 맡긴 묶음을 앱이 더는 모르면(앱 자료가 지워짐) 올렸는지 알 수 없는 것으로 끝낸다. 원본은 그대로 둔다.
    lost() {
      const list = puts();
      if (list.length >= 20) return;
      for (const g of groups) if (!g.feeding) for (const [id, c] of g.ids) if (!known(g, id)) {
        g.ended.set(id, {id, mode: g.wire.mode, whole: g.wire.whole, total: c.n, done: 0, failed: c.n, left: 0, state: 'done', reason: '', first: 'unknown', sent: 0, size: c.size, sids: [], moved: [], dirs: []});
      }
    },
    // 'run'(도는 중) · 'stopped'(앱이 멈춤 — 앱이 이어 올린다) · 'blocked'(남은 것을 앱이 받지 않음) · 'done'(모두 끝).
    state(g) {
      if (g.feeding) return 'run';
      const all = [...g.ids.keys()].map(id => known(g, id));
      if (all.some(j => !j || j.state === 'run')) return 'run';
      if (all.some(j => j.state === 'stopped')) return 'stopped';
      return !g.rest.length ? 'done' : g.blocked ? 'blocked' : 'run';
    },
    // 무리를 한 묶음처럼: 수는 처음 고른 전체 기준, 말은 사람이 고른 것(옮기기·복사) 그대로.
    view(g) {
      const m = putMerge([...g.ids.keys()].map(id => known(g, id)).filter(Boolean)) || {id: '', done: 0, failed: 0, sent: 0, reason: '', first: '', dirs: [], sids: []};
      const st = this.state(g);
      // 모두 끝났는데 올린 수가 맡긴 수보다 적으면 모자란 만큼은 못 올린 것이다(올렸는지 확인되지 않음 — 원본을 두고 그렇게 알린다).
      const short = st === 'done' ? Math.max(0, g.total - m.done - m.failed - g.dropped) : 0;
      const failed = m.failed + g.dropped + short;
      return {...m, failed, first: m.first || (g.dropped ? 'cancelled' : short ? 'unknown' : ''), mode: g.mode, whole: g.tree && g.mode === 'move', total: g.total, size: g.size, left: g.total - m.done - failed, rest: restOf(g), state: st === 'blocked' ? 'stopped' : st};
    },
    // 지금 휴지통으로 보낼 폰 원본 경로(한 번만 준다).
    //   폴더째: 모든 묶음이 끝났고 하나도 빠짐없이 올렸을 때만 전부, 아니면 하나도 없음. 낱개 옮기기: 앱이 '올렸다'고 알려 준 파일만(묶음마다).
    take(g) {
      if (g.mode !== 'move') return [];
      let list;
      if (g.tree) {
        const v = this.view(g);
        list = v.state === 'done' && v.failed === 0 && v.done === g.total && !g.rest.length ? g.items.map(x => x.path) : [];
      } else list = [...g.ended.values()].filter(j => j.mode === 'move').flatMap(j => j.moved || []);
      const out = list.filter(p => !g.taken.has(p));
      for (const p of out) g.taken.add(p);
      return out;
    },
    // 끝난 무리를 놓는다(앱 기록도 지움).
    finish(g) {
      groups.delete(g);
      for (const id of g.ids.keys()) { byId.delete(id); if (jobOf(id)) seen(id); }
    },
    // 로그인이 바뀜: 이 화면은 무리를 잊는다(앱에 맡긴 것은 앱이 그 사람 것으로 이어 간다).
    clear() { groups.clear(); byId.clear(); }
  };
}
