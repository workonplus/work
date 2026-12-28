// HLTH-걷기 ③(요청 4321번, 설계 docs/design/health-steps.md 3-1·5절): 걷기(걸음 수) 습관의 가져오기·고치기·안내 한 줄.
// home-repeat.js가 줄·시트의 주인이고, 이 파일은 걸음 수 칸 글(HTML)과 그 안 누름·입력·저장, 폰에서 가져오기만 맡는다(그리기는 ctx로 주인에게).
// - 가져오기: 습관을 다 그린 뒤 한가할 때 최근 7일을 폰에 묻고, 서버 값과 달라진 날만 저장한다(새 날은 한 번에 한 요청). 10분 안에는 다시 묻지 않는다.
// - 걷기를 삼성 헬스 것만 넘기는 앱(0.5.66~)이면 30일을 물어 저장된 날도 새 기준으로 맞춘다. 다 맞추면 습관에 표시(fields.walk_basis = 3)를 서버에 남겨 한 번만 한다(repeat-steps-pull.js).
// - 손으로 고친 걸음(data.edited)은 가져오기가 덮지 않는다. [다시 가져오기]가 그날의 고친 표시를 푼다.
// - 손으로 적던 '걸음 수' 습관은 사용자가 [허용]·[가져오기]를 누를 때 같은 습관 그대로 걷기 모양으로 바꾼다(이름·목표·적어 둔 숫자 그대로).
// 기기 저장 없음. 숫자를 기록(log)에 남기지 않는다.
import {STEP_DAYS, STEP_GAP_MS, STEP_BACK_DAYS, stepsValue, withSteps, byHand, fromPhone, readInput, pickWalk, isWalk, noteLine} from './repeat-steps-model.mjs';
import {addDays, checkGoalOf, STEPS_GOAL} from './repeat-model.mjs';
import {readEntries, addEntry, updateEntry, trashEntry, restoreEntry, reshapeTrack, removeCheck, recordCheck, isDuplicate} from './repeat-data.js';
import {phoneHealthApp, phoneSamsungOnly, phoneHealthState, onPhoneHealth, askHealthState, askHealthPermission, openHealthSettings, openHealthInstall, readHealthDays} from './phone-health.js';
import {notify} from './small-notice.js';
import {saveLook, saveAttrs} from './save-guard.mjs';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const idle = fn => (globalThis.requestIdleCallback ? requestIdleCallback(fn, {timeout: 3000}) : setTimeout(fn, 300));
let last = {key: '', at: 0}; // 홈 줄과 생활 › 습관이 함께 쓰는 '마지막으로 가져온 때'. 화면 메모리
const phoneDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ctx: {rt, today(), scope(), ready(), loading(), visible(), tracks(), entries(), setEntries(fn), checkOf(id, day), putCheck(c), dropCheck(id, day),
//       linesRead(day) = 그날부터의 기록 줄을 읽었나, setTrack(row), roots(), dayOf(el), changed(id), redraw(), reload(), flush(), showSaved(id, day), saveFail(what, retry)}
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
    if (!walk || syncing || !ctx.ready() || !ctx.visible() || phoneHealthState().state !== 'ready' || !phoneHealthState().fields.includes('steps')) return syncing || Promise.resolve();
    const key = `${ctx.scope()}|${walk.id}`;
    if (!force && last.key === key && Date.now() - last.at < STEP_GAP_MS) return Promise.resolve();
    last = {key, at: Date.now()};
    const to = lastDay(), near = addDays(to, 1 - STEP_DAYS), wide = phoneSamsungOnly() && walk.fields?.walk_basis !== 3;
    syncing = import('./repeat-steps-pull.js').then(async m => { // 가져올 때만 받는 파일(첫 화면 무게)
      const got = await m.pullSteps({ctx, entryOf, queue}, walk, wide ? addDays(to, -STEP_BACK_DAYS) : near, to, near);
      flags.fail = !got; if (!got?.days.length) return;
      flags.zero = !got.days.some(d => d.day >= near && d.steps > 0);
      if (wide && got.done) { paintNotes(); await m.markWide(ctx, walk.id); }
    }).catch(() => { flags.fail = true; }).finally(() => { syncing = null; paintNotes(); });
    return syncing;
  }

  // ---- 그날 칸(걸음 수) ----
  const canAgain = (v, day) => byHand(v) && phoneHealthState().state === 'ready' && day <= lastDay() && day >= addDays(lastDay(), -STEP_BACK_DAYS);
  const srcHtml = (v, day) => (v?.steps == null ? '' : `<span>${byHand(v) ? (v.app ? '수정함' : '') : esc(v.app || '')}</span>${canAgain(v, day) ? '<button type="button" class="row-act" data-walk-again>다시 가져오기</button>' : ''}`);
  // SAVE1: [저장] 상태. inp = 지금 화면 칸(없으면 저장된 값 그대로 그릴 때).
  function look(t, day, inp = null) {
    const steps = valueOf(t.id, day)?.steps ?? null, got = inp && readInput(inp.validity?.badInput ? 'x' : inp.value);
    return saveLook({changed: !!got && (!!got.error || got.value !== steps), busy: queue.has(keyOf(t.id, day)), saved: steps != null});
  }
  function panelHtml(t, day) {
    const v = valueOf(t.id, day), memo = ctx.checkOf(t.id, day)?.memo;
    return `<div class="hrp-walk"><label class="hrp-f"><input type="number" inputmode="numeric" min="0" step="any" data-walk-in value="${v?.steps ?? ''}" aria-label="${esc(t.name)} 걸음 수"><span>걸음</span></label>`
      + `<button type="button" class="row-act" data-walk-save${saveAttrs(look(t, day))}>저장</button><span class="hrp-saved" data-repeat-saved role="status" aria-live="polite"></span></div>`
      + `<div class="hrp-walk-src" data-walk-src>${srcHtml(v, day)}</div>${memo ? `<div class="hrp-walk-src">${esc(memo)}</div>` : ''}`;
  }
  // 숫자가 바뀐 뒤 열려 있는 칸을 맞춘다. 고치는 중(친 값이 있거나 초점이 있는) 칸은 그대로 둔다.
  function refresh(id) {
    for (const root of ctx.roots()) for (const box of root.querySelectorAll(`[data-repeat-field="${CSS.escape(id)}"]`)) {
      const day = ctx.dayOf(box), v = valueOf(id, day), src = box.querySelector('[data-walk-src]');
      for (const el of box.querySelectorAll('[data-walk-in]')) {
        if (el.value !== el.defaultValue || el === document.activeElement) continue;
        el.defaultValue = String(v?.steps ?? ''); el.value = el.defaultValue;
      }
      if (src) src.innerHTML = srcHtml(v, day);
    }
    ctx.paintSaves();
  }
  // 바뀐 걸음 수만 저장한다. button = [저장](바뀐 것이 없어도 알림).
  async function saveBox(el, t, {button = false} = {}) {
    const box = el.closest('[data-repeat-field]'), day = ctx.dayOf(box), inp = box.querySelector('[data-walk-in]');
    box.removeAttribute('data-dirty');
    const got = readInput(inp.validity?.badInput ? 'x' : inp.value);
    if (got.error) { notify(got.error, {error: true}); return false; }
    if (inp.value === inp.defaultValue) {
      if (!button) return true;
      if (cleared === keyOf(t.id, day)) { cleared = ''; return true; }
      await queue.get(keyOf(t.id, day));
      if (valueOf(t.id, day)?.steps != null) { ctx.showSaved(t.id, day); notify('저장했어요.'); } else notify('숫자를 넣어 주세요.');
      return true;
    }
    inp.defaultValue = inp.value;
    return commit(t, day, got.value, {button});
  }
  async function commit(t, day, value, {button = false} = {}) {
    cleared = '';
    if (value === null) return clear(t, day);
    const next = withSteps(valueOf(t.id, day), value, {hand: true});
    const was = entryOf(t.id, day);
    if (was) ctx.setEntries(list => list.map(x => (x === was ? {...x, data: next} : x)));
    else ctx.setEntries(list => [...list, {id: `tmp-${t.id}-${day}`, track_id: t.id, day, kind: 'steps', data: next, tmp: true}]);
    const ok = await send(t.id, day, () => store(t, day)); // 화면은 아래에서 먼저 바꾼다(send가 곧바로 changed를 부름)
    if (ok) { ctx.showSaved(t.id, day); if (button) notify('저장했어요.'); return true; }
    const now = entryOf(t.id, day);
    if (now?.data === next) ctx.setEntries(list => (was ? list.map(x => (x === now ? was : x)) : list.filter(x => x !== now)));
    // 저장하지 못한 숫자는 칸에 남긴다: 견줄 값을 서버 값으로 돌려 [저장]을 다시 누르면 또 보낸다.
    for (const root of ctx.roots()) for (const el of root.querySelectorAll(`[data-repeat-field="${CSS.escape(t.id)}"] [data-walk-in]`)) if (ctx.dayOf(el) === day && el.value === String(value)) el.defaultValue = String(valueOf(t.id, day)?.steps ?? '');
    ctx.changed(t.id);
    ctx.saveFail(`'${t.name}' 기록을`, () => void commit(t, day, value, {button}));
    return false;
  }
  // 같은 날의 보내기는 한 줄로. 가져오기와 겹치면 서버의 '하루 한 줄' 열쇠가 막고 아래 store·위 pull이 다시 읽어 맞춘다.
  function send(id, day, work) {
    const key = keyOf(id, day), before = queue.get(key);
    const run = Promise.resolve(before).then(work).then(() => true, () => false).then(ok => {
      if (queue.get(key) !== run) return ok; // 뒤에 같은 날을 또 고쳤다 — 그 보내기가 이어서 맡는다
      queue.delete(key);
      if (ok && ctx.loading()) hold.set(key, entryOf(id, day)); else hold.delete(key);
      ctx.paintSaves();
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
      row = await updateEntry(old.id, {data: byHand(data) ? withSteps(old.data, data.steps, {hand: true}) : old.data}, ctx.rt);
    }
    ctx.setEntries(list => [...list.filter(x => !(x.track_id === t.id && x.day === day && x.kind === 'steps')), (cur => (cur && cur.data !== data ? {...row, data: cur.data} : row))(entryOf(t.id, day))]);
  }
  // 칸을 비움 = 그날 걸음 삭제(기록 줄은 휴지통) + 옛 손 숫자도 뺌. 알림 [되돌리기]로 그대로 되살린다.
  // 전에 저장한 거리·운동 시간이 남아 있는 날은 그 값을 지우지 않게 걸음만 뺀다(휴지통으로 보내지 않음).
  async function clear(t, day) {
    await queue.get(keyOf(t.id, day));
    const e = entryOf(t.id, day), c = ctx.checkOf(t.id, day), rest = e && withSteps(e.data, null), keep = c?.minutes != null;
    if (!e && !c) return true;
    cleared = keyOf(t.id, day);
    ctx.setEntries(list => (rest ? list.map(x => (x === e ? {...e, data: rest} : x)) : list.filter(x => x !== e)));
    if (keep) ctx.putCheck({...c, num: null}); else ctx.dropCheck(t.id, day);
    const swap = row => ctx.setEntries(list => [...list.filter(x => x.id !== row.id), row]);
    const put = num => recordCheck(t.id, day, {num, minutes: c.minutes ?? null, memo: c.memo ?? null}, {had: keep}, ctx.rt);
    const ok = await send(t.id, day, async () => {
      if (rest) swap(await updateEntry(e.id, {data: rest}, ctx.rt)); else if (e) await trashEntry(e.id, ctx.rt);
      if (keep) await put(null); else if (c) await removeCheck(t.id, day, ctx.rt);
    });
    if (!ok) {
      if (e) swap(e); if (c) ctx.putCheck(c);
      ctx.redraw(); ctx.saveFail(`'${t.name}' 기록을`, () => void clear(t, day));
      return false;
    }
    notify(`${+day.slice(5, 7)}/${+day.slice(8)} '${t.name}' 기록을 삭제했어요.`, {deleted: true, label: `'${t.name}' 기록 삭제`, undo: async () => {
      if (c) ctx.putCheck({...c, ...await put(c.num ?? null)});
      if (e) { const row = rest ? await updateEntry(e.id, {data: e.data}, ctx.rt) : await restoreEntry(e.id, ctx.rt); swap(row); if (hold.has(keyOf(t.id, day))) hold.set(keyOf(t.id, day), row); } else hold.delete(keyOf(t.id, day));
      ctx.redraw();
      return {silent: true};
    }});
    return true;
  }
  // [다시 가져오기]: 그날의 고친 표시를 풀고 폰 숫자로. 폰에 그날 걸음이 없으면 아무것도 바꾸지 않는다.
  async function again(t, day) {
    await syncing;
    const got = await readHealthDays(day, day), inc = got.days?.find(d => d.day === day);
    if (!(inc?.steps > 0)) { notify(got.none ? '걸음을 가져오지 못했어요.' : '폰에 그날 걸음이 없어요.', {error: !!got.none}); return; }
    const cur = valueOf(t.id, day), was = entryOf(t.id, day);
    const data = withSteps(cur, inc.steps, {app: got.app || cur?.app});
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
  return {look, overlay, settle, noteHtml, paintNotes, onAct, wake, kick, panelHtml, refresh, saveBox, onClick, created, valueOf};
}
