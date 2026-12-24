// HLTH-달리기(요청 4321번, 설계 docs/design/health-runs.md 3·4·7절): 폰 앱이 읽은 달리기 운동 기록을 거리 습관에 저절로 넣기와 안내 한 줄.
// home-repeat.js가 줄·시트의 주인이고, 이 파일은 안내 글(HTML)·그 안 누름·폰에서 가져오기만 맡는다(그리기는 ctx로 주인에게).
// - 받는 습관은 사용자가 카드의 [가져오기]를 누를 때 서버에 켠다(fields.phone_run, 기기 저장 없음).
// - 습관을 다 그린 뒤 한가할 때 최근 7일(처음은 29일 전부터)을 폰에 묻고 새 달리기만 넣는다. 10분 안에는 다시 묻지 않는다.
// - 이미 있는 줄(휴지통 포함)과 겹치는 달리기는 넣지 않는다. 손으로 적은 달리기는 숫자를 그대로 두고 시작 시각만 채운다.
// 달리기 숫자를 기록(log)에 남기지 않는다.
import {RUN_DAYS, RUN_FIRST_DAYS, RUN_GAP_MS, pickRun, planRuns, runNote} from './repeat-runs-model.mjs';
import {addDays} from './repeat-model.mjs';
import {readRunMarks, addRunRows, patchStepsDay, updateTrack, isDuplicate} from './repeat-data.js';
import {phoneRunsApp, phoneHealthState, onPhoneHealth, askHealthState, askHealthPermission, openHealthSettings, openHealthInstall, readHealthRuns} from './phone-health.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const idle = fn => (globalThis.requestIdleCallback ? requestIdleCallback(fn, {timeout: 3000}) : setTimeout(fn, 300));
let last = {key: '', at: 0}; // 홈 줄과 생활 › 습관이 함께 쓰는 '마지막으로 가져온 때'(화면 메모리)
const phoneDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ctx: {rt, today(), scope(), ready(), visible(), tracks(), entries(), setEntries(fn), setTrack(row), markDone(id, day), roots(), changed(id), saveFail(what, retry)}
export function createRuns(ctx) {
  const flags = {want: false, asked: false, denied: false, fail: false, busy: false};
  let syncing = null;
  const lastDay = () => { const a = ctx.today(), b = phoneDay(); return a < b ? a : b; };
  const pick = () => pickRun(ctx.tracks(), ctx.entries());
  const canRead = () => { const {state, fields} = phoneHealthState(); return phoneRunsApp() === 'yes' && state === 'ready' && fields.includes('m') && fields.includes('min'); }; // 옛 앱에는 묻지도 서버를 읽지도 않는다

  // ---- 안내 한 줄 ---- (걷기 안내와 같은 자리·같은 모양. 상태가 바뀌면 그 자리 안만 바꾼다)
  function noteInner(t) {
    const {on, offer} = pick();
    const n = runNote({app: phoneRunsApp(), ...phoneHealthState(), on: on?.id === t.id, offer: offer.some(x => x.id === t.id), denied: flags.denied, fail: flags.fail});
    if (!n) return '';
    return `<span>${esc(n.text)}</span>${n.act ? `<button type="button" class="row-act" data-run-act="${n.act}" data-run-track="${esc(t.id)}"${flags.busy ? ' disabled' : ''}>${esc(n.label)}</button>` : ''}`;
  }
  const noteHtml = t => (t?.shape === 'distance' && !t.archived_at && phoneRunsApp() ? `<div class="hrp-walk-note" data-run-note="${esc(t.id)}">${noteInner(t)}</div>` : '');
  function paintNotes() {
    for (const root of ctx.roots()) for (const el of root.querySelectorAll('[data-run-note]')) {
      const t = ctx.tracks().find(x => x.id === el.dataset.runNote), html = t ? noteInner(t) : '';
      if (el.innerHTML !== html) el.innerHTML = html;
    }
  }
  function onAct(b) {
    const act = b.dataset.runAct; if (!act) return false;
    if (act === 'ask' || act === 'settings' || act === 'install') flags.want = true;
    if (act === 'ask' || act === 'settings') flags.asked = true;
    if (act === 'ask') askHealthPermission();
    else if (act === 'settings') openHealthSettings();
    else if (act === 'install') openHealthInstall();
    else if (act === 'again') { flags.fail = false; if (phoneHealthState().state === 'ready') void sync({force: true}); else askHealthState(); }
    else if (act === 'start') void start(b.dataset.runTrack);
    return true;
  }
  // [가져오기]: 이 습관을 달리기 받는 습관으로 서버에 켠 뒤 바로 가져온다(권한이 없으면 먼저 묻는다).
  async function start(id) {
    const t = pick().offer.find(x => x.id === id); if (!t || flags.busy) return;
    flags.busy = true; paintNotes();
    try {
      ctx.setTrack(await updateTrack(t.id, {fields: {...(t.fields || {}), phone_run: true}}, ctx.rt));
      flags.busy = false; paintNotes();
      if (canRead()) await sync({force: true});
      else if (phoneHealthState().state === 'ask') { flags.want = flags.asked = true; askHealthPermission(); }
    } catch {
      ctx.saveFail(`'${t.name}' 가져오기를`, () => void start(id));
    } finally { flags.busy = false; paintNotes(); }
  }

  onPhoneHealth(() => {
    const {state} = phoneHealthState();
    if (state === 'ready') flags.denied = false; else if (state === 'ask' && flags.asked) flags.denied = true;
    if (!ctx.ready()) return;
    paintNotes();
    if (state !== 'ready') return;
    if (flags.want) { flags.want = false; void sync({force: true}); } else kick();
  });
  function wake() { if (phoneRunsApp() === 'yes' && !phoneHealthState().state) askHealthState(); }
  function kick() { if (pick().on && canRead()) idle(() => void sync()); }

  function sync({force = false} = {}) {
    const {on} = pick();
    if (!on || syncing || !ctx.ready() || !ctx.visible() || !canRead()) return syncing || Promise.resolve();
    const key = `${ctx.scope()}|${on.id}`;
    if (!force && last.key === key && Date.now() - last.at < RUN_GAP_MS) return Promise.resolve();
    last = {key, at: Date.now()};
    syncing = pull(on).then(ok => { flags.fail = !ok; }, () => { flags.fail = true; }).finally(() => { syncing = null; paintNotes(); });
    return syncing;
  }
  // 서버 줄(휴지통 포함)을 읽고 → 폰에 묻고 → 새 달리기만 저장. 돌려줌: 됐으면 true, 폰이 못 읽었으면 false.
  async function pull(t) {
    const scope = ctx.scope(), gone = () => ctx.scope() !== scope || pick().on?.id !== t.id;
    const to = lastDay(), far = addDays(to, 1 - RUN_FIRST_DAYS);
    let rows = await readRunMarks({from: far, to}, ctx.rt);
    if (gone()) return true;
    const first = !rows.some(x => x.track_id === t.id && !x.deleted_at && x.data?.start); // 살아 있는 폰 줄이 없으면 처음으로 본다(지운 줄은 아래 견주기가 막아 되살아나지 않는다)
    const from = first ? far : addDays(to, 1 - RUN_DAYS);
    const got = await readHealthRuns(from, to);
    if (gone()) return true;
    if (got.none === 'no-permission' || got.none === 'no-app') { askHealthState(); return true; } // 그사이 권한이 꺼짐: 상태 줄이 알린다
    if (got.none) return got.none === 'busy';
    const runs = got.runs.filter(r => r.day >= from && r.day <= to);
    let wrote = false;
    for (let turn = 0; turn < 2 && !gone(); turn++) {
      const {add, mark} = planRuns(runs, rows, t.id);
      if (!add.length && !mark.length) break;
      let stale = false;
      if (add.length) try {
        const made = await addRunRows(t.id, add, ctx.rt);
        ctx.setEntries(list => [...list, ...made.filter(r => !list.some(x => x.id === r.id))]);
        for (const r of made) ctx.markDone(t.id, r.day);
        wrote = true;
      } catch (error) { if (!isDuplicate(error)) { if (wrote) ctx.changed(t.id); throw error; } stale = true; } // 다른 기기가 먼저 넣음
      for (const m of mark) {
        const row = await patchStepsDay(m.id, m.data, m.updatedAt, ctx.rt).catch(() => null);
        if (!row) { stale = true; continue; } // 그사이 다른 곳에서 고침 — 다시 읽어 맞춘다
        ctx.setEntries(list => list.map(x => (x.id === row.id ? row : x)));
        wrote = true;
      }
      if (!stale) break;
      rows = await readRunMarks({from: far, to}, ctx.rt);
    }
    if (wrote) ctx.changed(t.id);
    return true;
  }
  return {noteHtml, paintNotes, onAct, wake, kick};
}
