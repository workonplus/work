// HLTH-걷기 ③(요청 4321번, 설계 docs/design/health-steps.md 3-1·5절): 걷기(걸음 수) 습관의 가져오기·고치기·안내 한 줄.
// home-repeat.js가 줄·시트의 주인이고, 이 파일은 걷기 칸 글(HTML)과 그 안 누름·입력·저장, 폰에서 가져오기만 맡는다(그리기는 ctx로 주인에게).
// - 가져오기: 습관을 다 그린 뒤 한가할 때 최근 7일을 폰에 묻고, 서버 값과 달라진 날만 저장한다(새 날은 한 번에 한 요청). 10분 안에는 다시 묻지 않는다.
// - 손으로 고친 칸(data.edited)은 가져오기가 덮지 않는다. [다시 가져오기]가 그날의 고친 표시를 푼다.
// - 손으로 적던 '걸음 수' 습관은 사용자가 [허용]·[가져오기]를 누를 때 같은 습관 그대로 걷기 모양으로 바꾼다(이름·목표·적어 둔 숫자 그대로).
// 기기 저장 없음. 숫자를 기록(log)에 남기지 않는다.
import {STEP_KEYS, STEP_DAYS, STEP_GAP_MS, STEP_BACK_DAYS, stepsValue, mergeDay, editDay, fromPhone, kmInput, readInput, pickWalk, isWalk, noteLine} from './repeat-steps-model.mjs';
import {addDays, checkGoalOf, STEPS_GOAL} from './repeat-model.mjs';
import {readEntries, addEntry, updateEntry, trashEntry, restoreEntry, addStepsDays, patchStepsDay, reshapeTrack, removeCheck, recordCheck, isDuplicate} from './repeat-data.js';
import {phoneHealthApp, phoneHealthState, onPhoneHealth, askHealthState, askHealthPermission, openHealthSettings, openHealthInstall, readHealthDays} from './phone-health.js';
import {notify} from './small-notice.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const idle = fn => (globalThis.requestIdleCallback ? requestIdleCallback(fn, {timeout: 3000}) : setTimeout(fn, 300));
let last = {key: '', at: 0}; // 홈 줄과 생활 › 습관이 함께 쓰는 '마지막으로 가져온 때'(화면 메모리)
const phoneDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ctx: {rt, today(), scope(), ready(), loading(), visible(), tracks(), entries(), setEntries(fn), checkOf(id, day), putCheck(c), dropCheck(id, day),
//       setTrack(row), roots(), dayOf(el), changed(id), redraw(), reload(), flush(), showSaved(id, day), saveFail(what, retry)}
export function createSteps(ctx) {
  const flags = {want: false, asked: false, denied: false, zero: false, fail: false, busy: false};
  let syncing = null, cleared = ''; // cleared = 방금 비워서 삭제한 날(같은 누름의 [저장]이 삭제 알림을 덮지 않게, 한 번만)
  const queue = new Map(); // 'id|날짜' → 보내는 중 Promise(같은 날은 한 줄로)
  const keyOf = (id, day) => `${id}|${day}`;
  // 손으로 저장 중인(그리고 목록을 다시 읽는 사이 저장이 끝난) 날의 줄. 그 읽기가 저장 전 값을 들고 와도 overlay가 이 줄을 다시 얹는다(null = 비운 날).
  const hold = new Map();
  function overlay(list) {
    const next = list.filter(e => e.kind !== 'steps' || !hold.has(keyOf(e.track_id, e.day)));
    for (const [key, row] of hold) if (row) next.push(row); else ctx.dropCheck(...key.split('|'));
    settle();
    return next;
  }
  const settle = () => { for (const key of [...hold.keys()]) if (!queue.has(key)) hold.delete(key); };
  const entryOf = (id, day) => ctx.entries().find(e => e.track_id === id && e.day === day && e.kind === 'steps') || null;
  const valueOf = (id, day) => stepsValue(entryOf(id, day), ctx.checkOf(id, day));
  const lastDay = () => { const a = ctx.today(), b = phoneDay(); return a < b ? a : b; }; // 폰 시간대의 오늘이 서울보다 늦으면(해외) 그날까지만

  // ---- 안내 한 줄 ---- (자리 글은 noteHtml, 상태가 바뀌면 paintNotes가 그 자리 안만 바꾼다 — 입력 중인 칸은 그대로)
  function noteInner(t) {
    const {walk, hand} = pickWalk(ctx.tracks());
    if (t.id !== (walk || hand)?.id) return '';
    const mine = ctx.entries().filter(e => e.track_id === t.id && e.kind === 'steps'), app = phoneHealthApp();
    if (hand && app === '') return '';
    const n = noteLine({app, ...phoneHealthState(), walk: !!walk, any: mine.length > 0 || ctx.hasHand(t.id), zero: flags.zero, fail: flags.fail,
      denied: flags.denied || mine.some(e => fromPhone(e.data))});
    if (!n) return '';
    const how = n.how ? `<details class="hrp-walk-how"><summary>순서 보기</summary><ol>${n.how.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>` : '';
    return `<span>${esc(n.text)}</span>${n.act ? `<button type="button" class="row-act" data-walk-act="${n.act}"${flags.busy ? ' disabled' : ''}>${esc(n.label)}</button>` : ''}${how}`;
  }
  const noteHtml = t => (isWalk(t) || t.id === pickWalk(ctx.tracks()).hand?.id ? `<div class="hrp-walk-note" data-walk-note="${esc(t.id)}">${noteInner(t)}</div>` : '');
  function paintNotes() {
    for (const root of ctx.roots()) for (const el of root.querySelectorAll('[data-walk-note]')) {
      const t = ctx.tracks().find(x => x.id === el.dataset.walkNote), html = t ? noteInner(t) : '';
      if (el.innerHTML !== html) el.innerHTML = html;
    }
  }
  function onAct(b) {
    const act = b.dataset.walkAct; if (!act) return false;
    if (act === 'ask' || act === 'settings' || act === 'install') flags.want = true;
    if (act === 'ask' || act === 'settings') flags.asked = true;
    if (act === 'ask') askHealthPermission();
    else if (act === 'settings') openHealthSettings();
    else if (act === 'install') openHealthInstall();
    else if (act === 'again') { flags.fail = false; if (phoneHealthState().state === 'ready') void sync({force: true}); else askHealthState(); }
    else if (act === 'start') void startHand();
    return true;
  }

  // ---- 가져오기 ----
  onPhoneHealth(() => {
    const {state} = phoneHealthState();
    if (state === 'ready') flags.denied = false; else if (state === 'ask' && flags.asked) flags.denied = true;
    if (!ctx.ready()) return;
    paintNotes();
    if (state !== 'ready') return;
    if (flags.want) { flags.want = false; if (pickWalk(ctx.tracks()).hand) void startHand(); else void sync({force: true}); }
    else kick();
  });
  // 읽기를 시작할 때 상태를 미리 묻는다(앱 안에서만, 앱 다리라 네트워크 요청이 아님).
  function wake() { if (phoneHealthApp() === 'yes' && !phoneHealthState().state) askHealthState(); }
  function kick() { if (phoneHealthState().state === 'ready') idle(() => void sync()); }
  // 손으로 적던 걸음 수 습관 → 걷기(같은 줄의 모양만 바꿈). 적어 둔 숫자(했음 줄)는 그대로 두고 읽어서 보인다.
  async function startHand() {
    const {hand} = pickWalk(ctx.tracks()); if (!hand || flags.busy) return;
    flags.busy = true; paintNotes();
    try {
      await ctx.flush();
      const r = await reshapeTrack(hand.id, {updatedAt: hand.updated_at, shape: 'steps', value: {name: hand.name, cadence: hand.cadence, per_week: hand.per_week, weekdays: hand.weekdays,
        fields: {goal: {num: checkGoalOf(hand) ?? STEPS_GOAL}}}}, ctx.rt);
      if (r.status === 'stale') { ctx.reload(); return; }
      if (r.status !== 'ok') throw new Error('confirm');
      ctx.setTrack(r.track);
      flags.busy = false; ctx.redraw();
      await sync({force: true});
    } catch {
      ctx.saveFail(`'${hand.name}' 가져오기를`, () => void startHand());
    } finally { flags.busy = false; paintNotes(); }
  }
  function sync({force = false} = {}) {
    const {walk} = pickWalk(ctx.tracks());
    if (!walk || syncing || !ctx.ready() || !ctx.visible() || phoneHealthState().state !== 'ready') return syncing || Promise.resolve();
    const key = `${ctx.scope()}|${walk.id}`;
    if (!force && last.key === key && Date.now() - last.at < STEP_GAP_MS) return Promise.resolve();
    last = {key, at: Date.now()};
    const to = lastDay();
    syncing = pull(walk, addDays(to, 1 - STEP_DAYS), to).then(got => { flags.fail = !got; if (got?.length) flags.zero = phoneHealthState().fields.includes('steps') && !got.some(d => d.steps > 0); },
      () => { flags.fail = true; }).finally(() => { syncing = null; paintNotes(); });
    return syncing;
  }
  // 폰에 묻고 바뀐 날만 저장. 돌려줌: 받은 날들(실패면 null, 그사이 계정·화면이 바뀌었으면 []).
  async function pull(t, from, to) {
    const scope = ctx.scope(), gone = () => ctx.scope() !== scope || !ctx.tracks().some(x => x.id === t.id && isWalk(x));
    const got = await readHealthDays(from, to);
    if (gone()) return [];
    if (got.none === 'no-permission' || got.none === 'no-app') { askHealthState(); return []; } // 그사이 권한이 꺼짐: 상태 줄이 알린다
    if (got.none) return got.none === 'busy' ? [] : null;
    const days = got.days.filter(d => d.day >= from && d.day <= to);
    await Promise.all(queue.values());
    let wrote = false;
    for (let turn = 0; turn < 2 && !gone(); turn++) {
      const add = [], fix = [];
      for (const d of days) {
        const e = entryOf(t.id, d.day), data = e?.tmp ? null : mergeDay(e, ctx.checkOf(t.id, d.day), d, got.app);
        if (data) (e ? fix : add).push({e, day: d.day, data});
      }
      if (!add.length && !fix.length) break;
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
        }
      } catch (error) { if (wrote) ctx.changed(t.id); throw error; }
      if (!stale) break;
      const fresh = await readEntries({from, to, kinds: ['steps']}, ctx.rt);
      ctx.setEntries(list => [...list.filter(x => x.tmp || x.track_id !== t.id || x.day < from || x.day > to), ...fresh.filter(f => f.track_id === t.id && !list.some(x => x.tmp && x.track_id === t.id && x.day === f.day))]);
      wrote = true;
    }
    if (wrote) ctx.changed(t.id);
    return days;
  }

  // ---- 그날 칸(숫자 셋) ----
  const canAgain = (v, day) => !!v?.edited?.length && phoneHealthState().state === 'ready' && day <= lastDay() && day >= addDays(lastDay(), -STEP_BACK_DAYS);
  const srcHtml = (v, day) => (!v ? '' : `<span>${v.edited?.length ? (fromPhone(v) || v.app ? '수정함' : '') : esc(v.app || '')}</span>${canAgain(v, day) ? '<button type="button" class="row-act" data-walk-again>다시 가져오기</button>' : ''}`);
  const inputText = (k, v) => (k === 'm' ? kmInput(v?.m) : v?.[k] ?? '');
  function panelHtml(t, day) {
    const v = valueOf(t.id, day), memo = ctx.checkOf(t.id, day)?.memo;
    const cell = (k, before, unit, label) => `<label class="hrp-f">${before ? `<span>${before}</span>` : ''}<input type="number" inputmode="${k === 'm' ? 'decimal' : 'numeric'}" min="0" step="any" data-walk-in="${k}" value="${esc(inputText(k, v))}" aria-label="${esc(t.name)} ${label}"><span>${unit}</span></label>`;
    return `<div class="hrp-walk">${cell('steps', '', '걸음', '걸음 수')}${cell('m', '', 'km', '거리(km)')}${cell('min', '운동', '분', '운동 시간(분)')}`
      + `<button type="button" class="row-act" data-walk-save>저장</button><span class="hrp-saved" data-repeat-saved role="status" aria-live="polite"></span></div>`
      + `<div class="hrp-walk-src" data-walk-src>${srcHtml(v, day)}</div>${memo ? `<div class="hrp-walk-src">${esc(memo)}</div>` : ''}`;
  }
  // 숫자가 바뀐 뒤 열려 있는 칸을 맞춘다. 고치는 중(친 값이 있거나 초점이 있는) 칸은 그대로 둔다.
  function refresh(id) {
    for (const root of ctx.roots()) for (const box of root.querySelectorAll(`[data-repeat-field="${CSS.escape(id)}"]`)) {
      const day = ctx.dayOf(box), v = valueOf(id, day), src = box.querySelector('[data-walk-src]');
      for (const el of box.querySelectorAll('[data-walk-in]')) {
        if (el.value !== el.defaultValue || el === document.activeElement) continue;
        el.defaultValue = String(inputText(el.dataset.walkIn, v)); el.value = el.defaultValue;
      }
      if (src) src.innerHTML = srcHtml(v, day);
    }
  }
  // 칸에서 바뀐 숫자만 저장한다. button = [저장](바뀐 것이 없어도 알림).
  async function saveBox(el, t, {button = false} = {}) {
    const box = el.closest('[data-repeat-field]'), day = ctx.dayOf(box), changes = {}, moved = [];
    box.removeAttribute('data-dirty');
    for (const inp of box.querySelectorAll('[data-walk-in]')) {
      const got = inp.validity?.badInput ? readInput(inp.dataset.walkIn, 'x') : readInput(inp.dataset.walkIn, inp.value);
      if (got.error) { notify(got.error, {error: true}); return false; }
      if (inp.value !== inp.defaultValue) { changes[inp.dataset.walkIn] = got.value; moved.push(inp); }
    }
    for (const inp of moved) inp.defaultValue = inp.value; // 세 칸이 모두 맞을 때만 '보낸 값'으로 친다(한 칸이 틀려 멈추면 앞 칸에 친 숫자도 아직 안 보낸 것)
    if (!Object.keys(changes).length) {
      if (!button) return true;
      if (cleared === keyOf(t.id, day)) { cleared = ''; return true; }
      await queue.get(keyOf(t.id, day));
      if (valueOf(t.id, day)) { ctx.showSaved(t.id, day); notify('저장했어요.'); } else notify('숫자를 넣어 주세요.');
      return true;
    }
    return commit(t, day, changes, {button});
  }
  async function commit(t, day, changes, {button = false} = {}) {
    cleared = '';
    const next = editDay(valueOf(t.id, day), changes);
    if (!next) return clear(t, day);
    const was = entryOf(t.id, day);
    if (was) ctx.setEntries(list => list.map(x => (x === was ? {...x, data: next} : x)));
    else ctx.setEntries(list => [...list, {id: `tmp-${t.id}-${day}`, track_id: t.id, day, kind: 'steps', data: next, tmp: true}]);
    const ok = await send(t.id, day, () => store(t, day)); // 화면은 아래에서 먼저 바꾼다(send가 곧바로 changed를 부름)
    if (ok) { ctx.showSaved(t.id, day); if (button) notify('저장했어요.'); return true; }
    const now = entryOf(t.id, day);
    if (now?.data === next) ctx.setEntries(list => (was ? list.map(x => (x === now ? was : x)) : list.filter(x => x !== now)));
    ctx.changed(t.id);
    ctx.saveFail(`'${t.name}' 기록을`, () => void commit(t, day, changes, {button}));
    return false;
  }
  // 같은 날의 보내기는 한 줄로. 가져오기와 겹치면 서버의 '하루 한 줄' 열쇠가 막고 아래 store·위 pull이 다시 읽어 맞춘다.
  function send(id, day, work) {
    const key = keyOf(id, day), before = queue.get(key);
    const run = Promise.resolve(before).then(work).then(() => true, () => false).then(ok => {
      if (queue.get(key) !== run) return ok; // 뒤에 같은 날을 또 고쳤다 — 그 보내기가 이어서 맡는다
      queue.delete(key);
      if (ok && ctx.loading()) hold.set(key, entryOf(id, day)); else hold.delete(key);
      return ok;
    });
    queue.set(key, run); hold.set(key, entryOf(id, day)); ctx.changed(id);
    return run;
  }
  async function store(t, day) {
    const e = entryOf(t.id, day); if (!e) return;
    const data = e.data;
    let row;
    if (!e.tmp) row = await updateEntry(e.id, {data}, ctx.rt);
    else try { row = await addEntry({trackId: t.id, day, kind: 'steps', data}, ctx.rt); }
    catch (error) {
      if (!isDuplicate(error)) throw error; // 다른 기기(또는 가져오기)가 그날 줄을 먼저 넣음 → 그 줄에 이 값을 얹는다
      const [old] = (await readEntries({from: day, to: day, kinds: ['steps']}, ctx.rt)).filter(x => x.track_id === t.id);
      if (!old) throw error;
      const mine = Object.fromEntries((data.edited || []).map(k => [k, data[k]]));
      row = await updateEntry(old.id, {data: editDay(old.data, mine)}, ctx.rt);
    }
    ctx.setEntries(list => [...list.filter(x => !(x.track_id === t.id && x.day === day && x.kind === 'steps')), (cur => (cur && cur.data !== data ? {...row, data: cur.data} : row))(entryOf(t.id, day))]);
  }
  // 칸을 모두 비움 = 그날 기록 삭제(휴지통) + 옛 손 숫자도 뺌. 알림 [되돌리기]로 그대로 되살린다.
  async function clear(t, day) {
    await queue.get(keyOf(t.id, day));
    const e = entryOf(t.id, day), c = ctx.checkOf(t.id, day);
    if (!e && !c) return true;
    cleared = keyOf(t.id, day);
    ctx.setEntries(list => list.filter(x => x !== e)); ctx.dropCheck(t.id, day);
    const ok = await send(t.id, day, async () => { if (e) await trashEntry(e.id, ctx.rt); if (c) await removeCheck(t.id, day, ctx.rt); });
    if (!ok) {
      if (e) ctx.setEntries(list => [...list, e]); if (c) ctx.putCheck(c);
      ctx.redraw(); ctx.saveFail(`'${t.name}' 기록을`, () => void clear(t, day));
      return false;
    }
    notify(`${+day.slice(5, 7)}/${+day.slice(8)} '${t.name}' 기록을 삭제했어요.`, {deleted: true, label: `'${t.name}' 기록 삭제`, undo: async () => {
      if (c) ctx.putCheck({...c, ...await recordCheck(t.id, day, {num: c.num ?? null, minutes: c.minutes ?? null, memo: c.memo ?? null}, {}, ctx.rt)});
      if (e) { const row = await restoreEntry(e.id, ctx.rt); ctx.setEntries(list => [...list, row]); if (hold.has(keyOf(t.id, day))) hold.set(keyOf(t.id, day), row); } else hold.delete(keyOf(t.id, day));
      ctx.redraw();
      return {silent: true};
    }});
    return true;
  }
  // [다시 가져오기]: 그날의 고친 표시를 풀고 폰 숫자로. 폰에 그날 걸음이 없으면 아무것도 바꾸지 않는다.
  async function again(t, day) {
    await syncing;
    const got = await readHealthDays(day, day), inc = got.days?.find(d => d.day === day);
    if (!inc || !STEP_KEYS.some(k => inc[k] > 0)) { notify(got.none ? '걸음을 가져오지 못했어요.' : '폰에 그날 걸음이 없어요.', {error: !!got.none}); return; }
    const cur = valueOf(t.id, day), was = entryOf(t.id, day);
    const data = mergeDay({data: {...cur, edited: []}}, null, inc, got.app) || {...cur, edited: undefined};
    delete data.edited;
    const row = {...(was || {id: `tmp-${t.id}-${day}`, track_id: t.id, day, kind: 'steps', tmp: true}), data};
    ctx.setEntries(list => (was ? list.map(x => (x === was ? row : x)) : [...list, row]));
    if (await send(t.id, day, () => store(t, day))) { ctx.changed(t.id); notify('폰 숫자로 바꿨어요.'); return; }
    ctx.setEntries(list => (was ? list.map(x => (x.id === was.id ? was : x)) : list.filter(x => x !== row)));
    ctx.changed(t.id); ctx.saveFail(`'${t.name}' 기록을`, () => void again(t, day));
  }
  function onClick(b, t, day) {
    if (b.matches('[data-walk-save]')) { void saveBox(b, t, {button: true}); return true; }
    if (b.matches('[data-walk-again]')) { void again(t, day); return true; }
    return false;
  }
  // 걷기를 새로 만들었을 때(앱 안): 바로 권한을 묻거나 가져온다(설계 5-3절).
  function created() {
    const {state} = phoneHealthState();
    if (state === 'ask') { flags.want = flags.asked = true; askHealthPermission(); } else if (state === 'ready') void sync({force: true});
  }
  return {overlay, settle, noteHtml, paintNotes, onAct, wake, kick, panelHtml, refresh, saveBox, onClick, created, valueOf};
}
