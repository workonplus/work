// HAB-운동(요청 4184, 설계 docs/design/repeat-tracks.md 5-3·5-4절, 시안 docs/design/mockups/repeat-tracks.html ⑤⑥):
// '습관' 줄 아래 빠른 입력 칸 — 웨이트(세트 모양)·달리기·수영(거리·시간 모양) — 과 시트의 종목별 추이·이번 주 합.
// home-repeat.js가 줄·시트의 주인이고, 이 파일은 두 모양의 칸 글(HTML)과 그 안 누름·입력 처리만 맡는다(그리기는 ctx.redraw로 주인에게).
// - 세트(웨이트): HABITCHIP으로 무게·횟수 칸을 걷어 냄 — 근력은 칩·시트 달력 칸에서 한 날 칠하기 ↔ 지우기. 옛 세트 기록 줄은 그대로 남는다.
// - 거리·시간: 종류(달리기·수영) · 거리(km / 수영 m) · 시간(분:초) 칸, 페이스는 계산 글자. 두 칸이 다 맞으면 저장(그날 줄 하나 더하기).
// - 지우기는 휴지통만(줄 [삭제] → deleted_at, 알림 [되돌리기]). 기기 저장 없음.
import {SPORTS, parseDuration, fmtDuration, parseDistance, distanceInput, paceText} from './repeat-exercise-model.mjs';
import {addEntry, updateEntry, trashEntry, restoreEntry} from './repeat-data.js';
import {notify} from './small-notice.js';
import {saveAsking} from './save-guard.mjs';
import {keepMine, dropMine} from './kept-mine.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
export const EXERCISE_SHAPES = new Set(['distance']); // HABITCHIP: 근력('sets')은 칩·시트 달력 칸 칠하기(home-repeat.js paintDay) — 무게·횟수 칸 없음
const SAVE_MS = 500;

// ctx: {rt, day(), entries() → 배열(이 화면 메모리), setEntries(fn), markDone(trackId, day), redraw(), saveFail(text, retry)}
export function createExercise(ctx) {
  const ui = new Map(); // trackId → {pick: 종목 이름, adding: bool, draft: {sport, dist, time}, more: bool}
  const timers = new Map(); // entryId → {timer, data}
  const st = id => { if (!ui.has(id)) ui.set(id, {pick: '', adding: false, draft: null, more: false}); return ui.get(id); };
  const of = (trackId, day) => ctx.entries().filter(e => e.track_id === trackId && e.day === day);
  const hist = trackId => ctx.entries().filter(e => e.track_id === trackId);

  // ---- 칸 글 ---- (칸 닫기 ✕ 없음 — 칸은 칩을 다시 눌러 닫는다)
  function defaultSport(t) {
    const last = hist(t.id).at(-1)?.data?.sport;
    return last || (/수영|swim/i.test(t.name) ? 'swim' : 'run');
  }
  function runRow({id = '', sport, dist = '', time = '', meters = 0, seconds = 0}) {
    const pace = paceText(sport, meters, seconds);
    const seg = `<span class="ds-seg ds-seg-sm ds-seg-meta" role="group" aria-label="종류">${SPORTS.map(s => `<button type="button" class="ds-seg-btn" data-ex-sport="${s.id}" aria-pressed="${sport === s.id}">${s.name}</button>`).join('')}</span>`;
    return `<div class="hrp-run" ${id ? `data-ex-run="${esc(id)}"` : 'data-ex-run-draft'}>${seg}`
      + `<label class="hrp-f"><input type="number" inputmode="decimal" step="any" min="0" data-ex-dist value="${esc(dist)}" aria-label="거리(${sport === 'swim' ? 'm' : 'km'})"><span>${sport === 'swim' ? 'm' : 'km'}</span></label>`
      + `<label class="hrp-f"><input type="text" inputmode="numeric" class="hrp-time" data-ex-time value="${esc(time)}" placeholder="분:초" aria-label="시간(분:초)"></label>`
      + `<span class="hrp-pace" data-ex-pace>${esc(pace)}</span>${id ? `<button type="button" class="row-act" data-ex-trash="${esc(id)}">삭제</button>` : ''}</div>`;
  }
  function distanceHtml(t, day) {
    const s = st(t.id), today = of(t.id, day);
    const rows = today.map(e => runRow({id: e.id, sport: e.data.sport, dist: distanceInput(e.data.sport, e.data.meters), time: fmtDuration(e.data.seconds), meters: e.data.meters, seconds: e.data.seconds}));
    if (!today.length || s.more) { s.draft ||= {sport: defaultSport(t), dist: '', time: ''}; const d = s.draft; rows.push(runRow({sport: d.sport, dist: d.dist, time: d.time, meters: parseDistance(d.sport, d.dist) || 0, seconds: parseDuration(d.time) || 0})); }
    const more = today.length && !s.more ? '<button type="button" class="row-act" data-ex-more>+ 한 번 더</button>' : '';
    return rows.join('') + (more ? `<div class="hrp-ex-foot">${more}</div>` : '');
  }
  // 줄 아래 칸 안쪽(HABITCHIP: 근력 칸은 걷어 냄 — 칩·시트 달력 칸 모두 칠하기 ↔ 지우기).
  function panelHtml(t, day) {
    return `<div class="hrp-ex" data-ex-shape="${t.shape}" data-ex-track="${esc(t.id)}">${distanceHtml(t, day)}</div>`;
  }

  // ---- 저장 ----
  const pendingData = e => timers.get(e.id)?.data || e.data;
  function queueSave(e, data) {
    const cur = timers.get(e.id); if (cur) clearTimeout(cur.timer);
    const before = e.data;
    timers.set(e.id, {data, before: cur?.before || before, timer: setTimeout(() => void flush(e.id), SAVE_MS)});
  }
  async function flush(id) {
    const cur = timers.get(id); if (!cur) return;
    clearTimeout(cur.timer); timers.delete(id);
    ctx.setEntries(list => list.map(x => (x.id === id ? {...x, data: cur.data} : x)));
    try {
      const row = await saveAsking(() => updateEntry(id, {data: cur.data}, ctx.rt), null, null);
      ctx.setEntries(list => list.map(x => (x.id === id ? {...x, ...row} : x))); dropMine(`entry:${id}`);
    } catch (error) {
      // 앱 점검 03: 다른 곳에서 바뀐 기록을 덮지 않기로 했으면 그 기록을, 이미 삭제한 기록이면 줄을 빼서 보인다.
      if (error?.fresh) { ctx.setEntries(list => list.map(x => (x.id === id ? {...x, ...error.fresh} : x))); ctx.redraw();
        keepMine(`entry:${id}`, '운동 기록', () => { const e = ctx.entries().find(x => x.id === id); if (e) { queueSave(e, cur.data); void flush(id).then(() => ctx.redraw()); } else { notify('그 기록이 지금 화면에 없어 저장하지 못했어요.', {error: true, record: false}); return false; } }); return; }
      if (error?.code === 'note_missing') { ctx.setEntries(list => list.filter(x => x.id !== id)); ctx.redraw(); notify('이미 삭제한 기록이에요.', {error: true}); return; }
      ctx.setEntries(list => list.map(x => (x.id === id ? {...x, data: cur.before} : x)));
      ctx.redraw();
      ctx.saveFail('운동 기록을', () => { const e = ctx.entries().find(x => x.id === id); if (e) { queueSave(e, cur.data); void flush(id); } });
    }
  }
  const flushAll = () => Promise.all([...timers.keys()].map(flush));
  async function create(t, day, kind, data) {
    const temp = {id: `tmp-${Date.now()}`, track_id: t.id, day, kind, data, created_at: new Date().toISOString(), tmp: true};
    ctx.setEntries(list => [...list, temp]); ctx.markDone(t.id, day); ctx.redraw();
    try {
      const row = await addEntry({trackId: t.id, day, kind, data}, ctx.rt);
      ctx.setEntries(list => list.map(x => (x.id === temp.id ? row : x)));
      ctx.redraw();
      return row;
    } catch {
      ctx.setEntries(list => list.filter(x => x.id !== temp.id)); ctx.redraw();
      ctx.saveFail('운동 기록을', () => void create(t, day, kind, data));
      return null;
    }
  }
  async function trash(id) {
    const e = ctx.entries().find(x => x.id === id); if (!e || e.tmp) return;
    timers.delete(id);
    ctx.setEntries(list => list.filter(x => x.id !== id)); ctx.redraw();
    const label = '거리 기록 삭제';
    try {
      await trashEntry(id, ctx.rt);
      notify('휴지통으로 옮겼어요.', {deleted: true, label, undo: async () => { const row = await restoreEntry(id, ctx.rt); ctx.setEntries(list => [...list, row]); ctx.redraw(); return true; }});
    } catch {
      ctx.setEntries(list => [...list, e]); ctx.redraw();
      notify('삭제하지 못했어요.', {error: true});
    }
  }

  // ---- 누름·입력 ----
  function onClick(b, t, day) {
    const s = st(t.id), today = of(t.id, day);
    if (b.matches('[data-ex-trash]')) { void trash(b.dataset.exTrash); return true; }
    if (b.matches('[data-ex-more]')) { s.more = true; s.draft = {sport: defaultSport(t), dist: '', time: ''}; ctx.redraw(); return true; }
    if (b.matches('[data-ex-sport]')) {
      const box = b.closest('[data-ex-run],[data-ex-run-draft]'), sport = b.dataset.exSport;
      if (box?.hasAttribute('data-ex-run-draft')) { s.draft = {...readRow(box), sport}; ctx.redraw(); return true; }
      const e = today.find(x => x.id === box?.dataset.exRun); if (!e || e.tmp || e.data.sport === sport) return true;
      const meters = parseDistance(sport, box.querySelector('[data-ex-dist]').value);
      if (meters) { queueSave(e, {...e.data, sport, meters}); void flush(e.id); ctx.redraw(); }
      return true;
    }
    return false;
  }
  const readRow = box => ({sport: box.querySelector('[data-ex-sport][aria-pressed="true"]')?.dataset.exSport || 'run', dist: box.querySelector('[data-ex-dist]')?.value || '', time: box.querySelector('[data-ex-time]')?.value || ''});
  function onChange(el, t, day) {
    const s = st(t.id), today = of(t.id, day);
    if (el.matches('[data-ex-dist],[data-ex-time]')) {
      const box = el.closest('[data-ex-run],[data-ex-run-draft]'), r = readRow(box);
      const meters = parseDistance(r.sport, r.dist), seconds = parseDuration(r.time);
      const pace = box.querySelector('[data-ex-pace]'); if (pace) pace.textContent = paceText(r.sport, meters || 0, seconds || 0);
      if (box.hasAttribute('data-ex-run-draft')) {
        s.draft = r;
        if (meters && seconds) { s.draft = null; s.more = false; void create(t, day, 'distance', {sport: r.sport, meters, seconds}); }
        return true;
      }
      const e = today.find(x => x.id === box.dataset.exRun);
      if (e && !e.tmp && meters && seconds && (meters !== e.data.meters || seconds !== e.data.seconds)) { queueSave(e, {...e.data, meters, seconds}); void flush(e.id); }
      return true;
    }
    return false;
  }

  return {panelHtml, onClick, onChange, flushAll, hasEntries: (id, day) => of(id, day).length > 0};
}
