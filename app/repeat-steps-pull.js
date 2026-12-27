// HLTH-걷기 ③(요청 4321번, 설계 docs/design/health-steps.md 3-1·13절): 폰에서 온 걸음 수를 서버 값과 견줘 달라진 날만 저장한다.
// 습관을 다 그린 뒤 가져올 때만 repeat-steps.js가 import()로 받는다(폰 앱에서만 쓰므로 첫 화면 사슬에 넣지 않음). 화면·안내는 repeat-steps.js가 맡는다.
import {mergeDay, EMPTY_DAY, fromPhone, isWalk} from './repeat-steps-model.mjs';
import {ENTRY_FIELDS, TRACK_FIELDS, wsId, readEntries, addStepsDays, patchStepsDay, removeCheck, isDuplicate} from './repeat-data.js';
import {askHealthState, readHealthDays} from './phone-health.js';

const enc = encodeURIComponent;
const NONE = Object.freeze({days: [], done: false});
// 다른 앱 숫자만 들어 있던 걷기 날을 휴지통으로. 읽은 판 그대로일 때만(그사이 고쳤으면 false).
async function dropStepsDay(id, updatedAt, rt) {
  const rows = await rt.api(`/rest/v1/app_repeat_entries?id=eq.${enc(id)}&workspace_id=eq.${enc(wsId(rt))}&updated_at=eq.${enc(updatedAt)}&select=${ENTRY_FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body: {deleted_at: new Date().toISOString()}});
  return Array.isArray(rows) && !!rows[0];
}
// 지난 30일을 새 기준으로 다 맞췄다는 표시를 습관에 저장한다(fields.walk_basis = 3, 설계 14절, 서버 20261229190000). 읽은 판 그대로일 때만 써서
// 그사이 다른 기기가 바꾼 목표를 덮지 않는다. 못 남기면(판이 다름·서버가 거절·연결 끊김) 조용히 둔다 — 다음에 30일을 다시 견줄 뿐이다.
export async function markWide(ctx, id) {
  const scope = ctx.scope(), find = () => ctx.tracks().find(x => x.id === id && isWalk(x)), t = find();
  if (!t) return;
  try {
    const rows = await ctx.rt.api(`/rest/v1/app_repeat_tracks?id=eq.${enc(id)}&workspace_id=eq.${enc(wsId(ctx.rt))}&updated_at=eq.${enc(t.updated_at)}&select=${TRACK_FIELDS}`, {method: 'PATCH', prefer: 'return=representation', body: {fields: {...(t.fields || {}), walk_basis: 3}}});
    const row = Array.isArray(rows) && rows[0], now = ctx.scope() === scope && find();
    if (row && now && now.updated_at === t.updated_at) ctx.setTrack({...now, fields: row.fields, updated_at: row.updated_at}); // 보내는 사이 설정을 저장했으면 그 줄이 이긴다
  } catch {}
}
// 폰에 묻고 바뀐 날만 저장(near보다 옛날은 이미 있는 줄만 고침). 돌려줌: {days: 받은 날들, done}(실패면 null, 그사이 계정·화면이 바뀌었으면 days []).
// done = 받은 날을 모두 견주고 저장까지 끝남. 두 번 견주고도 남은 날이 있거나, 견줄 저장된 줄을 못 읽었거나, 걸음이 든 날이 하나도 없으면(폰 연결 전) false.
export async function pullSteps({ctx, entryOf, queue}, t, from, to, near) {
  const scope = ctx.scope(), gone = () => ctx.scope() !== scope || !ctx.tracks().some(x => x.id === t.id && isWalk(x));
  const got = await readHealthDays(from, to);
  if (gone()) return NONE;
  if (got.none === 'no-permission' || got.none === 'no-app') { askHealthState(); return NONE; } // 그사이 권한이 꺼짐: 상태 줄이 알린다
  if (got.none) return got.none === 'busy' ? NONE : null;
  const days = got.days.filter(d => d.day >= from && d.day <= to);
  await Promise.all(queue.values());
  const read = ctx.linesRead(from); // 견줄 저장된 줄을 읽었나
  let wrote = false, all = false;
  // 걸음을 비운 날: 서버가 저절로 만든 빈 '했음'도 뺀다(손으로 적은 값·메모가 있으면 둔다).
  const uncheck = async day => {
    const c = ctx.checkOf(t.id, day);
    if (c && c.num == null && c.minutes == null && !c.memo) { await removeCheck(t.id, day, ctx.rt); ctx.dropCheck(t.id, day); }
  };
  for (let turn = 0; turn < 2 && !gone(); turn++) {
    const add = [], fix = [], drop = [];
    for (const d of days) {
      const e = entryOf(t.id, d.day);
      if (d.day < near && !fromPhone(e?.data)) continue; // 옛날은 폰에서 온 걸음이 있는 줄만(없는 날·손으로 적은 날은 그대로)
      const data = e?.tmp ? null : mergeDay(e, ctx.checkOf(t.id, d.day), d, got.app);
      if (data === EMPTY_DAY) drop.push(e);
      else if (data) (e ? fix : add).push({e, day: d.day, data});
    }
    if (!add.length && !fix.length && !drop.length) { all = true; break; }
    let stale = false;
    if (add.length) try {
      const rows = await addStepsDays(t.id, add, ctx.rt);
      const mine = new Set(rows.map(r => r.day));
      ctx.setEntries(list => [...list, ...rows.filter(r => !list.some(x => x.track_id === t.id && x.day === r.day && mine.has(x.day)))]);
      wrote = true;
    } catch (error) { if (!isDuplicate(error)) { if (wrote) ctx.changed(t.id); throw error; } stale = true; } // 다른 기기가 먼저 넣은 날
    try {
      for (const f of fix) {
        const row = await patchStepsDay(f.e.id, f.data, f.e.updated_at, ctx.rt);
        if (!row) { stale = true; continue; } // 그사이 다른 곳에서 고침 — 다시 읽어 맞춘다
        ctx.setEntries(list => list.map(x => (x.id === row.id && x.data === f.e.data ? row : x))); // 보내는 사이 손으로 고쳤으면 그 값이 이긴다
        wrote = true;
        if (f.data.steps == null) await uncheck(f.day);
      }
      for (const e of drop) { // 다른 앱 걸음뿐이던 날: 기록 줄은 휴지통으로
        if (entryOf(t.id, e.day)?.data !== e.data) continue; // 보내는 사이 손으로 적음
        if (!await dropStepsDay(e.id, e.updated_at, ctx.rt)) { stale = true; continue; }
        ctx.setEntries(list => list.filter(x => x.id !== e.id || x.data !== e.data));
        wrote = true;
        await uncheck(e.day);
      }
    } catch (error) { if (wrote) ctx.changed(t.id); throw error; }
    if (!stale) { all = true; break; }
    const fresh = await readEntries({from, to, kinds: ['steps']}, ctx.rt);
    ctx.setEntries(list => [...list.filter(x => x.tmp || x.track_id !== t.id || x.day < from || x.day > to), ...fresh.filter(f => f.track_id === t.id && !list.some(x => x.tmp && x.track_id === t.id && x.day === f.day))]);
    wrote = true;
  }
  if (wrote) ctx.changed(t.id);
  return {days, done: all && !gone() && read && days.some(d => d.steps > 0)};
}
