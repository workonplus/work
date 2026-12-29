// HAB-운동(요청 4184, 설계 docs/design/repeat-tracks.md 5-3·5-4절, 시안 docs/design/mockups/repeat-tracks.html ⑤⑥):
// '습관' 줄 아래 빠른 입력 칸 — 웨이트(세트 모양)·달리기·수영(거리·시간 모양) — 과 시트의 종목별 추이·이번 주 합.
// home-repeat.js가 줄·시트의 주인이고, 이 파일은 두 모양의 칸 글(HTML)과 그 안 누름·입력 처리만 맡는다(그리기는 ctx.redraw로 주인에게).
// - 세트(웨이트): HABITCHIP으로 무게·횟수 칸을 걷어 냄 — 근력은 칩·시트 달력 칸에서 한 날 칠하기 ↔ 지우기. 옛 세트 기록 줄은 그대로 남는다.
// - 거리·시간: 종류(달리기·수영) · 거리(km / 수영 m) · 시간(분:초) 칸, 페이스는 계산 글자. 두 칸이 다 맞으면 저장(그날 줄 하나 더하기).
// - 등산(설계 22절): 종류 칸에서 [등산]을 고르면 거리·페이스 대신 산 이름(전에 적은 산은 목록에서 골라 넣기)·왕복 시간(시:분) 두 칸. 저장 규칙은 같다(둘 다 맞으면 저장).
//   저장한 줄의 종류를 바꿨는데 새 종류의 칸이 아직 비었으면(달리기 → 등산) 서버 줄은 그대로 두고, 칸이 다 차면 그때 고친다.
// - 막 더한 줄은 서버 답이 오기 전에도 고치기·종류 바꾸기·삭제를 받는다: 화면에 먼저 하고, 답이 오면 달라진 것만 이어 보낸다(making).
//   더하기가 안 되면 친 글은 그 칸에 남고([다시 시도]·[삭제]) 달력·합에는 세지 않는다(lost).
// - 지우기는 휴지통만(줄 [삭제] → deleted_at, 알림 [되돌리기]). 기기 저장 없음.
import {SPORTS, parseDuration, fmtDuration, parseDistance, distanceInput, paceText, isHike, mountainName, parseHikeTime, hikeTimeInput, recentMountains} from './repeat-exercise-model.mjs';
import {addEntry, updateEntry, trashEntry, restoreEntry, readHikes} from './repeat-data.js';
import {notify} from './small-notice.js';
import {saveAsking, sameValue} from './save-guard.mjs';
import {keepMine, dropMine} from './kept-mine.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
export const EXERCISE_SHAPES = new Set(['distance']); // HABITCHIP: 근력('sets')은 칩·시트 달력 칸 칠하기(home-repeat.js paintDay) — 무게·횟수 칸 없음
const SAVE_MS = 500;

// ctx: {rt, day(), entries() → 배열(이 화면 메모리), setEntries(fn), markDone(trackId, day), redraw(), changed(trackId) = 칩·카드·달력 글자만, saveFail(text, retry)}
export function createExercise(ctx) {
  const ui = new Map(); // trackId → {pick: 종목 이름, adding: bool, draft: {sport, dist, time, mountain}, swap: Map(기록 줄 id → 종류를 바꾸는 중인 칸 값), lost: Map(임시 id → {day, r: 더하지 못한 줄의 칸 값}), more: bool}
  let seq = 0;
  const timers = new Map(); // entryId → {timer, data}
  const making = new Map(); // 임시 id → {data: 지금 화면 값, gone: 그사이 삭제함} — 더하는 중(서버 답이 오기 전)
  const st = id => { if (!ui.has(id)) ui.set(id, {pick: '', adding: false, draft: null, swap: new Map(), lost: new Map(), more: false}); return ui.get(id); };
  const of = (trackId, day) => ctx.entries().filter(e => e.track_id === trackId && e.day === day);
  const hist = trackId => ctx.entries().filter(e => e.track_id === trackId);

  // ---- 칸 글 ---- (칸 닫기 ✕ 없음 — 칸은 칩을 다시 눌러 닫는다)
  function defaultSport(t) {
    const last = hist(t.id).at(-1)?.data?.sport;
    return last || (/수영|swim/i.test(t.name) ? 'swim' : /등산|산행|hik/i.test(t.name) ? 'hike' : 'run');
  }
  const parseTime = (sport, text) => (sport === 'hike' ? parseHikeTime(text) : parseDuration(text));
  const timeText = (sport, sec) => (sport === 'hike' ? hikeTimeInput(sec) : fmtDuration(sec));
  // 기록 줄 ↔ 칸 값({sport, dist, time, mountain}). 칸이 다 맞지 않으면 null(아직 저장하지 않음).
  const rowOf = d => ({sport: d.sport, dist: distanceInput(d.sport, d.meters), time: timeText(d.sport, d.seconds), mountain: d.mountain || ''});
  function dataOf(r) {
    const seconds = parseTime(r.sport, r.time), mountain = mountainName(r.mountain), meters = r.sport === 'hike' ? null : parseDistance(r.sport, r.dist);
    if (!seconds) return null;
    if (r.sport === 'hike') return mountain ? {sport: r.sport, mountain, seconds} : null;
    return meters ? {sport: r.sport, meters, seconds} : null;
  }
  // 심박·시작 시각(폰에서 온 달리기 표시)은 종류를 바꿔도 남는다 — 지워지면 같은 운동이 폰에서 다시 들어온다.
  const keepOf = d => Object.fromEntries(['avg_hr', 'start'].filter(k => d[k] != null).map(k => [k, d[k]]));
  // 종류를 바꾼 칸 값: 시간 글자는 종류마다 뜻이 달라(28:04 = 분:초, 3:20 = 시:분) 같은 시간으로 다시 쓴다.
  function turn(r, sport) {
    if ((r.sport === 'hike') === (sport === 'hike')) return {...r, sport};
    const sec = parseTime(r.sport, r.time);
    return {...r, sport, time: sec ? timeText(sport, sec) : ''};
  }

  // ---- 전에 적은 산 ---- (고르는 목록. 화면이 읽어 둔 12주 줄 + 그 앞은 등산 칸을 처음 그릴 때 한 번 읽어 목록 안만 채운다 — 줄 모양은 그대로)
  const past = {key: '', rows: []};
  const mountainOptions = () => recentMountains([...ctx.entries(), ...past.rows]).map(n => `<option value="${esc(n)}"></option>`).join('');
  function loadMountains() {
    const key = ctx.rt.context.read()?.workspace?.id || ''; if (!key || past.key === key) return;
    past.key = key; past.rows = [];
    void readHikes(ctx.rt).then(rows => {
      if (past.key !== key) return;
      past.rows = rows; const html = mountainOptions();
      for (const el of document.querySelectorAll('[data-ex-mountains]')) if (el.innerHTML !== html) el.innerHTML = html;
    }, () => { if (past.key === key) past.key = ''; }); // 못 읽으면 다음에 칸을 그릴 때 다시(12주 안 산은 그대로 고를 수 있다)
  }
  const againHtml = id => `<button type="button" class="row-act" data-ex-again="${esc(id)}">다시 시도</button>`;
  function runRow({id = '', sport, dist = '', time = '', mountain = '', lost = false}, listId = '') {
    const pace = paceText(sport, parseDistance(sport, dist) || 0, parseTime(sport, time) || 0), hike = sport === 'hike';
    const seg = `<span class="ds-seg ds-seg-sm ds-seg-meta" role="group" aria-label="종류">${SPORTS.map(s => `<button type="button" class="ds-seg-btn" data-ex-sport="${s.id}" aria-pressed="${sport === s.id}">${s.name}</button>`).join('')}</span>`;
    return `<div class="hrp-run"${hike ? ' data-hike' : ''} ${id ? `data-ex-run="${esc(id)}"` : 'data-ex-run-draft'}>${seg}`
      + (hike ? `<input type="text" class="hrp-memo" data-ex-mountain list="${esc(listId)}" autocomplete="off" maxlength="30" value="${esc(mountain)}" placeholder="산 이름" aria-label="산 이름">`
        + `<label class="hrp-f"><span>왕복</span><input type="text" inputmode="numeric" class="hrp-time" data-ex-time value="${esc(time)}" placeholder="시:분" aria-label="왕복 시간(시:분)"></label>`
        : `<label class="hrp-f"><input type="number" inputmode="decimal" step="any" min="0" data-ex-dist value="${esc(dist)}" aria-label="거리(${sport === 'swim' ? 'm' : 'km'})"><span>${sport === 'swim' ? 'm' : 'km'}</span></label>`
      + `<label class="hrp-f"><input type="text" inputmode="numeric" class="hrp-time" data-ex-time value="${esc(time)}" placeholder="분:초" aria-label="시간(분:초)"></label>`
        + `<span class="hrp-pace" data-ex-pace>${esc(pace)}</span>`)
      + `${lost ? againHtml(id) : ''}${id ? `<button type="button" class="row-act" data-ex-trash="${esc(id)}">삭제</button>` : ''}</div>`;
  }
  function distanceHtml(t, day) {
    const s = st(t.id), today = of(t.id, day);
    const list = today.map(e => ({id: e.id, ...(s.swap.get(e.id) || rowOf(e.data))}));
    for (const [id, x] of s.lost) if (x.day === day) list.push({...x.r, id, lost: true});
    const more = list.length && !s.more ? '<button type="button" class="row-act" data-ex-more>+ 한 번 더</button>' : '';
    if (!more) { s.draft ||= {sport: defaultSport(t), dist: '', time: '', mountain: ''}; list.push({...s.draft, id: ''}); }
    const listId = `hrpMountains-${t.id}-${day}`, hike = list.some(r => r.sport === 'hike');
    if (hike) loadMountains();
    return list.map(r => runRow(r, listId)).join('') + (hike ? `<datalist id="${esc(listId)}" data-ex-mountains>${mountainOptions()}</datalist>` : '') + (more ? `<div class="hrp-ex-foot">${more}</div>` : '');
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
    const track = ctx.entries().find(x => x.id === id)?.track_id; if (track) ctx.changed?.(track); // 고친 값이 칩·카드·달력에도 바로 보이게(열린 칸은 그대로)
    const mine = making.get(id); if (mine) { mine.data = cur.data; return; } // 아직 더하는 중: 답이 오면 create가 이어 보낸다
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
  const flushAll = () => { for (const s of ui.values()) s.swap.clear(); return Promise.all([...timers.keys()].map(flush)); }; // 칸을 떠난다: 채우지 않은 종류 바꾸기는 없던 일로
  const boxesOf = id => [...document.querySelectorAll('.hrp-ex [data-ex-run]')].filter(b => b.dataset.exRun === id);
  async function create(t, day, kind, data) {
    const s = st(t.id), temp = {id: `tmp-${Date.now()}-${++seq}`, track_id: t.id, day, kind, data, created_at: new Date().toISOString(), tmp: true}, mine = {data, gone: false};
    making.set(temp.id, mine);
    ctx.setEntries(list => [...list, temp]); ctx.markDone(t.id, day); ctx.redraw();
    let row = null;
    try { row = await addEntry({trackId: t.id, day, kind, data}, ctx.rt); } catch { /* 아래에서 */ }
    making.delete(temp.id);
    const swap = s.swap.get(temp.id); s.swap.delete(temp.id);
    if (!row) {
      if (mine.gone) return;
      ctx.setEntries(list => list.filter(x => x.id !== temp.id));
      const boxes = boxesOf(temp.id), r = swap || rowOf(mine.data);
      s.lost.set(temp.id, {day, r: boxes[0] ? readRow(boxes[0], r) : r}); // 칸에 보이는 글 그대로(비운 칸을 옛 값으로 저장하지 않게)
      for (const b of boxes) b.querySelector('[data-ex-trash]').insertAdjacentHTML('beforebegin', againHtml(temp.id));
      ctx.changed(t.id); // 칸은 다시 그리지 않는다 — 치는 중인 글이 남게
      ctx.saveFail('운동 기록을', () => again(t, temp.id));
      return;
    }
    const late = !sameValue(mine.data, data);
    if (mine.gone) { await sendTrash({...row, data: mine.data}, late); return; }
    if (swap) s.swap.set(row.id, swap);
    ctx.setEntries(list => list.map(x => (x.id === temp.id ? {...row, data: mine.data} : x)));
    // 줄은 그대로 두고 id만 서버 것으로 — 다시 그리면 치는 중인 글과 초점이 사라진다.
    for (const b of boxesOf(temp.id)) { b.dataset.exRun = row.id; b.querySelector('[data-ex-trash]').dataset.exTrash = row.id; }
    ctx.changed(t.id);
    if (late) { timers.set(row.id, {data: mine.data, before: row.data, timer: 0}); void flush(row.id); }
  }
  // 더하지 못한 줄을 지금 칸 값으로 다시 더한다. 이미 다시 더했거나 지웠으면 아무것도 하지 않는다(두 줄이 되지 않게).
  function again(t, id) {
    const s = st(t.id), x = s.lost.get(id); if (!x) return;
    const data = dataOf(x.r);
    if (!data) { const box = boxesOf(id)[0]; ([...(box?.querySelectorAll('input') || [])].find(el => !el.value.trim()) || box?.querySelector('[data-ex-time]'))?.focus(); return; } // 덜 찬 칸으로
    s.lost.delete(id); void create(t, x.day, 'distance', data);
  }
  async function trash(id) {
    const e = ctx.entries().find(x => x.id === id); if (!e) return;
    timers.delete(id);
    ctx.setEntries(list => list.filter(x => x.id !== id)); ctx.redraw();
    const mine = making.get(id); if (mine) { mine.gone = true; return; } // 아직 더하는 중: 답이 오면 create가 휴지통으로
    await sendTrash(e);
  }
  // late: 더하는 사이 고친 값이 서버에 아직 없다 — 되돌리면 고친 값이 나오게 먼저 보낸다.
  async function sendTrash(e, late = false) {
    try {
      if (late) await updateEntry(e.id, {data: e.data}, ctx.rt);
      await trashEntry(e.id, ctx.rt);
      notify('휴지통으로 옮겼어요.', {deleted: true, label: '거리 기록 삭제', undo: async () => { const row = await restoreEntry(e.id, ctx.rt); ctx.setEntries(list => [...list, row]); ctx.redraw(); return true; }});
    } catch {
      ctx.setEntries(list => [...list, e]); ctx.redraw();
      notify('삭제하지 못했어요.', {error: true});
    }
  }

  // ---- 누름·입력 ----
  function onClick(b, t, day) {
    const s = st(t.id), today = of(t.id, day);
    if (b.matches('[data-ex-trash]')) { if (s.lost.delete(b.dataset.exTrash)) ctx.redraw(); else void trash(b.dataset.exTrash); return true; }
    if (b.matches('[data-ex-again]')) { again(t, b.dataset.exAgain); return true; }
    if (b.matches('[data-ex-more]')) { s.more = true; s.draft = {sport: defaultSport(t), dist: '', time: '', mountain: ''}; ctx.redraw(); return true; }
    if (b.matches('[data-ex-sport]')) {
      const box = b.closest('[data-ex-run],[data-ex-run-draft]'), sport = b.dataset.exSport;
      if (box?.hasAttribute('data-ex-run-draft')) { s.draft = turn(readRow(box, s.draft), sport); ctx.redraw(); return true; }
      const x = s.lost.get(box?.dataset.exRun); if (x) { x.r = turn(readRow(box, x.r), sport); ctx.redraw(); return true; }
      const e = today.find(x => x.id === box?.dataset.exRun); if (!e) return true;
      const now = s.swap.get(e.id) || rowOf(e.data); if (now.sport === sport) return true;
      const next = turn(readRow(box, now), sport), data = dataOf(next);
      if (sport === e.data.sport) s.swap.delete(e.id); // 고르다 만 것: 저장된 줄 그대로
      else if (data) { s.swap.delete(e.id); queueSave(e, {...keepOf(e.data), ...data}); void flush(e.id); }
      else s.swap.set(e.id, next);
      ctx.redraw();
      return true;
    }
    return false;
  }
  // 칸에 보이는 값 + 지금 종류에 없는 칸은 앞 값 그대로(달리기 ↔ 등산을 오가도 친 거리·산 이름이 남는다).
  const readRow = (box, was) => ({sport: box.querySelector('[data-ex-sport][aria-pressed="true"]')?.dataset.exSport || 'run',
    dist: box.querySelector('[data-ex-dist]')?.value ?? was?.dist ?? '', time: box.querySelector('[data-ex-time]')?.value || '', mountain: box.querySelector('[data-ex-mountain]')?.value ?? was?.mountain ?? ''});
  function onChange(el, t, day) {
    const s = st(t.id), today = of(t.id, day);
    if (el.matches('[data-ex-dist],[data-ex-time],[data-ex-mountain]')) {
      const box = el.closest('[data-ex-run],[data-ex-run-draft]'), draft = box.hasAttribute('data-ex-run-draft');
      const x = s.lost.get(box.dataset.exRun), e = draft || x ? null : today.find(y => y.id === box.dataset.exRun); if (!draft && !x && !e) return true;
      const r = readRow(box, x ? x.r : draft ? s.draft : s.swap.get(e.id) || rowOf(e.data)), data = dataOf(r);
      const pace = box.querySelector('[data-ex-pace]'); if (pace) pace.textContent = paceText(r.sport, parseDistance(r.sport, r.dist) || 0, parseDuration(r.time) || 0);
      const hikeSec = r.sport === 'hike' && el.matches('[data-ex-time]') && parseHikeTime(r.time); if (hikeSec) el.value = r.time = hikeTimeInput(hikeSec); // '320'·'3'으로 쳐도 읽은 시간을 바로 보인다
      if (x) { x.r = r; if (data) again(t, box.dataset.exRun); return true; } // 더하지 못한 줄도 새 칸과 같게: 고쳐서 다 맞으면 저장
      if (draft) {
        s.draft = r;
        if (data) { s.draft = null; s.more = false; void create(t, day, 'distance', data); }
        return true;
      }
      if (!data) { if (s.swap.has(e.id)) s.swap.set(e.id, r); return true; }
      const same = data.sport === e.data.sport && data.seconds === e.data.seconds && (isHike(data) ? data.mountain === e.data.mountain : data.meters === e.data.meters);
      if (same) return true;
      const swapped = s.swap.delete(e.id);
      queueSave(e, {...keepOf(e.data), ...data}); void flush(e.id);
      if (swapped) ctx.redraw();
      return true;
    }
    return false;
  }

  return {panelHtml, onClick, onChange, flushAll};
}
