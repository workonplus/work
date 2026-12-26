// 근력 운동 내용 창의 [운동 넣기](사용자 요청 12/25, 설계 docs/design/habit-note.md 2단계): 운동 종류·무게(맨몸·맨몸에 더한 무게)·횟수·세트.
// 자료 = 기록 줄(app_repeat_entries kind 'sets', data {exercise, sets:[{kg, reps, body?}]}) — 글자로만 남기지 않는다(나중에 종목별 추이).
//   body:true = 맨몸에 더한 무게(kg 0 = 맨몸). 서버 검사는 migration 20261229180000.
// 글 안에는 넣은 기록 한 칸(record_embed kind 'workout', id = 기록 줄)만 두고, 보이는 글은 볼 때마다 기록 줄에서 읽는다. 누르면 다시 고친다.
// 창이 먼저 닫혀도 하던 저장은 끝까지 가고 글에도 들어간다(finish). 못 넣은 것은 unsent에 남아 여는 곳(habit-note.js)이 알림 줄로 되찾게 한다.
// 글에서 그 칸을 빼면 창을 닫을 때 기록 줄도 휴지통으로(알림 [되돌리기]). 이 파일은 내용 창을 열 때만 불러온다. 기기 저장 없음.
import {exerciseName, sameExercise, recentExercises, roundKg, SETS_MAX, EXERCISE_MAX, setsSummary, setsStat, fmtNum} from './repeat-exercise-model.mjs';
import {readEntries, addEntry, updateEntry, trashEntry, restoreEntry} from './repeat-data.js';
import {EMBED_TEXT} from './ed-schema.mjs';
import {embedsOf} from './embed-model.mjs';
import {saveAsking, sameValue} from './save-guard.mjs';
import {notify} from './small-notice.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const WORKOUT = 'workout';
export const workoutIds = value => embedsOf(value).filter(e => e.kind === WORKOUT).map(e => e.id);
// 세트마다 다르면 하나씩('60kg×8 · 70kg×6'), 맨몸도 적는다.
const kgText = s => (s.kg ? `${s.body ? '맨몸+' : ''}${fmtNum(s.kg)}kg` : '맨몸');
export const eachSet = sets => (setsStat(sets).uniform ? `${sets[0].kg ? '' : '맨몸 × '}${setsSummary(sets)}` : sets.map(s => `${kgText(s)}×${s.reps}`).join(' · '));
export const workoutLine = data => `${exerciseName(data?.exercise) || '운동'} ${eachSet(data?.sets || [])}`.trim();
// 찾기·첫 줄에 쓰는 글자(raw_text): 편집기가 '[넣은 기록]'으로 적는 자리에 그 운동의 글을 차례대로 넣는다.
export function workoutText(value, text, dataOf) {
  const list = embedsOf(value); let i = 0;
  return list.length ? String(text).split(EMBED_TEXT).reduce((out, part) => { const e = list[i++], d = e?.kind === WORKOUT ? dataOf(e.id) : null; return out + (d ? workoutLine(d) : EMBED_TEXT) + part; }) : text;
}
// 그 종목의 지난번 세트(그날보다 앞 가장 최근). 없으면 null.
export function lastTime(entries, name, day) {
  const prev = entries.filter(e => e.day < day && e.data?.sets?.length && sameExercise(e.data?.exercise, name)).sort((a, b) => (b.day + (b.created_at || '')).localeCompare(a.day + (a.created_at || '')))[0];
  return prev ? prev.data.sets.map(s => ({...s})) : null;
}
// 폼의 줄(글자) ↔ 세트. 빈 무게는 0(맨몸일 때만), 틀리면 {error, at}.
const rowOf = s => ({kg: s.kg ? String(s.kg) : '', reps: String(s.reps), body: s.body === true || s.kg === 0});
export function readForm(name, rows) {
  const exercise = exerciseName(name);
  if (!exercise) return {error: '운동 이름을 적어 주세요.', at: 'name'};
  const sets = [];
  for (const [i, r] of rows.entries()) {
    const kg = r.kg.trim() === '' && r.body ? 0 : Number(r.kg.trim().replace(',', '.') || NaN), reps = Number(r.reps.trim() || NaN);
    if (!Number.isFinite(kg) || kg < 0 || kg > 500 || (!r.body && kg === 0)) return {error: '무게를 0.5~500 사이로 적거나 맨몸을 선택해 주세요.', at: `kg${i}`};
    if (!Number.isInteger(reps) || reps < 1 || reps > 100) return {error: '횟수를 1~100 사이로 적어 주세요.', at: `reps${i}`};
    sets.push({kg: roundKg(kg), reps, ...(r.body && roundKg(kg) > 0 ? {body: true} : {})});
  }
  return {data: {exercise, sets}};
}

// 창 하나에 하나. ctx: {rt, track, day, put(row): 화면 기록에 얹기, drop(id), changed(): 지금 글로 다시 저장(글자만 달라졌어도), handle(): 쓰는 창}
export function createWorkouts(ctx) {
  const {rt, track, day} = ctx, views = new Set(), rows = new Map(), made = new Set(); // made: 이 창에서 넣은 줄, rows: 이 습관의 살아 있는 세트 줄(전체 기간 — 전에 쓴 이름·지난번)
  const going = new Set(), unsent = []; // going: 보내는 중인 저장, unsent: 창이 닫힌 뒤 저장하지 못한 운동 {id(고치던 줄, 없으면 ''), data, tried, fresh(다른 곳에서 바뀜)}
  let form = null, layer = null, ready = null, shut = false, cut = false; // shut: 창이 닫혔다, cut: 다 적지 않아 넣지 않은 폼이 있었다
  const dataOf = id => rows.get(id)?.data || null;
  const all = () => [...rows.values()];
  const load = () => ready ||= readEntries({from: '2000-01-01', to: '2100-12-31', kinds: ['sets'], look: true}, rt).then(list => { for (const e of list) if (e.track_id === track.id) rows.set(e.id, e); });

  // ---- 글 안의 한 칸 ----
  function paintView(v) {
    const d = dataOf(v.id);
    v.dom.innerHTML = d ? `<button type="button" class="row-act hs-open" data-workout-open aria-label="${esc(`${workoutLine(d)} 수정`)}"><b>${esc(exerciseName(d.exercise))}</b> ${esc(eachSet(d.sets))}</button>`
      : '<span class="ed-embed-name">휴지통에 있는 운동</span><button type="button" class="row-act" data-workout-back>되살리기</button>';
  }
  const repaint = id => { for (const v of views) if (!id || v.id === id) paintView(v); };
  function nodeView(node) {
    const dom = document.createElement('div'), v = {id: String(node.attrs.id || '').toLowerCase(), dom};
    dom.className = 'ed-embed hs-line'; dom.contentEditable = 'false'; dom.dataset.workout = v.id;
    views.add(v); paintView(v);
    dom.addEventListener('click', e => {
      if (e.target.closest('[data-workout-open]')) { e.preventDefault(); openForm(v.id); }
      else if (e.target.closest('[data-workout-back]')) { e.preventDefault(); void back(v.id); }
    });
    return {dom, ignoreMutation: () => true, stopEvent: e => !!e.target?.closest?.('button'),
      update(n) { if (n.type !== node.type || n.attrs.kind !== WORKOUT) return false; const id = String(n.attrs.id || '').toLowerCase(); if (id !== v.id) { v.id = id; dom.dataset.workout = id; paintView(v); } node = n; return true; },
      destroy() { views.delete(v); }};
  }
  async function back(id) {
    try { const row = await restoreEntry(id, rt); rows.set(row.id, row); ctx.put(row); repaint(id); ctx.changed(); }
    catch { notify('되살리지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); }
  }

  // ---- 폼(글 위 도구 줄 아래, 창 안) ----
  const host = document.createElement('div');
  host.className = 'hs'; host.dataset.workoutHost = '';
  const keep = () => { form.name = host.querySelector('[data-hs="name"]')?.value ?? form.name; host.querySelectorAll('[data-hs-row]').forEach((el, i) => { form.rows[i].kg = el.querySelector('[data-hs="kg"]').value; form.rows[i].reps = el.querySelector('[data-hs="reps"]').value; }); };
  function paint(focus = '') {
    if (!form) { host.innerHTML = '<button type="button" class="row-act" data-hs-new>+ 운동 넣기</button>'; return; }
    const last = form.name.trim() ? lastTime(all(), form.name, day) : null, names = recentExercises(all().filter(e => e.id !== form.id), 8);
    host.innerHTML = `<form class="hs-form" data-enter-save novalidate aria-label="운동 넣기"><div class="hs-top"><input type="text" class="hs-name" data-hs="name" maxlength="${EXERCISE_MAX}" value="${esc(form.name)}" placeholder="운동 이름" aria-label="운동 이름" autocomplete="off">`
      + `${last ? `<button type="button" class="row-act" data-hs-last>지난번 그대로</button><span class="hs-hint">${esc(eachSet(last))}</span>` : ''}</div>`
      + `${names.length ? `<div class="hs-names" role="group" aria-label="전에 한 운동">${names.map(n => `<button type="button" class="ds-chip" data-hs-name="${esc(n)}" aria-pressed="${sameExercise(n, form.name)}">${esc(n)}</button>`).join('')}</div>` : ''}`
      + `<div class="hs-sets">${form.rows.map((r, i) => `<div class="hs-set" data-hs-row="${i}"><span class="hs-n">${i + 1}</span><button type="button" class="ds-chip" data-hs-body aria-pressed="${r.body}">맨몸</button>`
        + `<label class="hs-f">${r.body ? '<span>+</span>' : ''}<input type="text" inputmode="decimal" data-hs="kg" value="${esc(r.kg)}" placeholder="${r.body ? '0' : ''}" aria-label="${i + 1}세트 ${r.body ? '더한 무게' : '무게'}(kg)"><span>kg</span></label>`
        + `<label class="hs-f"><input type="text" inputmode="numeric" data-hs="reps" value="${esc(r.reps)}" aria-label="${i + 1}세트 횟수"><span>회</span></label>`
        + `${form.rows.length > 1 ? `<button type="button" class="icon-btn" data-hs-del aria-label="${i + 1}세트 빼기">×</button>` : ''}</div>`).join('')}</div>`
      + `<p class="hs-err" role="alert">${esc(form.error || '')}</p>`
      + `<div class="hs-acts">${form.rows.length < SETS_MAX ? '<button type="button" class="row-act" data-hs-add>+ 세트</button>' : ''}<span class="hs-gap"></span>${form.id ? '<button type="button" class="row-act" data-hs-drop>삭제</button>' : ''}<button type="button" class="row-act" data-hs-cancel>취소</button><button type="submit" class="secondary" data-enter-save-submit="nohint">${form.id ? '저장' : '넣기'}</button></div></form>`;
    if (focus) { const el = host.querySelector(focus); el?.focus({preventScroll: true}); el?.select?.(); }
  }
  function openForm(id = '') {
    const d = id && dataOf(id), prev = form;
    form = d ? {id, name: exerciseName(d.exercise), rows: d.sets.map(rowOf)} : {id: '', name: '', rows: [{kg: '', reps: '', body: false}]};
    if (!form.rows.length) form.rows = [{kg: '', reps: '', body: false}];
    form.was = written(form);
    if (!prev) openLayer();
    paint('[data-hs="name"]');
  }
  const written = f => JSON.stringify([f.name, f.rows]);
  // 뒤로가기 한 번 = 폼만 닫힘.
  const openLayer = () => { layer = window.KPTURouter?.layer?.open('habit-workout', {close: () => { layer = null; form = null; paint(); return true; }}) || null; };
  function closeForm() { if (!form) return; form = null; paint(); const l = layer; layer = null; l?.close(); ctx.handle()?.editor?.focus(); }
  function submit() {
    if (!form || form.busy) return;
    keep();
    const got = readForm(form.name, form.rows);
    form.error = got.error || '';
    if (got.error) { const i = /\d+$/.exec(got.at)?.[0]; paint(i == null ? '[data-hs="name"]' : `[data-hs-row="${i}"] [data-hs="${got.at.replace(/\d+$/, '')}"]`); return; }
    form.busy = true; for (const el of host.querySelectorAll('button,input')) if (el.type === 'text') el.readOnly = true; else el.disabled = true; // 보내는 동안 고친 것은 저장되지 않으므로 잠근다(글 칸은 초점을 두어 폰 자판이 내려가지 않게)
    const work = send(form, got.data).finally(() => going.delete(work)); going.add(work);
  }
  // 새 줄 넣기. 실패한 것을 다시 넣을 때는(tried = 전에 보낸 것들) 답만 끊기고 서버에는 들어간 줄이 있는지 먼저 본다(같은 운동이 두 줄로 남지 않게).
  async function add(data, tried) {
    const there = tried && (await readEntries({from: day, to: day, kinds: ['sets'], look: true}, rt)).find(e => e.track_id === track.id && !rows.has(e.id) && tried.some(d => sameValue(e.data, d)));
    if (there) return sameValue(there.data, data) ? there : updateEntry(there.id, {data}, rt);
    return addEntry({trackId: track.id, day, kind: 'sets', data}, rt);
  }
  async function send(mine, data) {
    const button = host.querySelector('[type="submit"]');
    try {
      const row = mine.id ? await saveAsking(() => updateEntry(mine.id, {data}, rt), null, button, () => !shut) : await add(data, mine.tried);
      rows.set(row.id, row); ctx.put(row);
      if (mine.id) repaint(row.id); else { made.add(row.id); insert(row.id); }
      ctx.changed(); // 기록 줄과 글이 떨어져 있는 틈이 짧게, 바로 저장한다
      if (form === mine) closeForm();
    } catch (error) {
      mine.tried = [...(mine.tried || []), data];
      if (shut) { unsent.push({id: mine.id, data, tried: mine.tried, fresh: !!error?.fresh}); return; }
      Object.assign(mine, {busy: false, error: error?.fresh ? '다른 곳에서 바뀌어 저장하지 않았어요.' : '저장하지 못했어요. 다시 눌러 주세요.'});
      if (!form) { form = mine; openLayer(); } // 보내는 사이 폼을 닫았으면 적은 것을 담아 다시 연다
      if (form === mine) paint(); else notify(`${workoutLine(data)} 저장하지 못했어요.`, {error: true, record: false});
    }
  }
  // 창이 닫히는 순간(ed-window finish): 적던 폼도 [넣기]·[저장]한 것으로 본다(이 창은 쓰는 대로 저장한다). 하던 저장이 모두 끝나는 약속을 돌려준다.
  function finish({removed = false} = {}) {
    const l = layer; layer = null;
    if (form && !form.busy && !removed) { keep(); if (written(form) !== form.was) { if (readForm(form.name, form.rows).data) submit(); else cut = true; } }
    l?.close(); shut = true;
    return going.size ? Promise.all(going) : null;
  }
  // 창이 닫힌 뒤 못 넣은 운동을 다시. mine: 사람이 [내 글로 저장]을 눌렀다(다른 곳에서 바뀐 줄도 내 것으로). 돌려줌: {ids: 새로 들어간 줄, edited: 고친 줄이 있나}
  async function resend(mine) {
    const ids = []; let edited = false;
    for (const u of unsent.splice(0)) {
      if (u.fresh && !mine) { unsent.push(u); continue; }
      try { const row = u.id ? await updateEntry(u.id, {data: u.data}, rt) : await add(u.data, u.tried); rows.set(row.id, row); ctx.put(row); if (u.id) edited = true; else { made.add(row.id); ids.push(row.id); } }
      catch (error) { unsent.push({...u, fresh: !!error?.fresh}); }
    }
    return {ids, edited};
  }
  // 커서가 있는 맨 위 단 바로 아래에 한 칸. 커서 줄이 비었으면 그 줄을 바꾼다. 그 뒤에는 늘 쓸 줄이 있다.
  function insert(id) {
    const ed = ctx.handle()?.late; if (!ed) return;
    const {view} = ed, {state} = view, N = state.schema.nodes, $at = state.selection.$from, node = N.record_embed.create({kind: WORKOUT, id});
    let from = state.doc.content.size, to = from;
    if ($at.depth) { const top = $at.node(1); from = to = $at.after(1); if (top.type === N.paragraph && !top.content.size) from = $at.before(1); }
    else if (state.selection.node) from = to = state.selection.to;
    let tr = state.tr.replaceWith(from, to, node); const end = from + node.nodeSize;
    if (!tr.doc.resolve(end).nodeAfter) tr = tr.insert(end, N.paragraph.create());
    tr = tr.setSelection(state.selection.constructor.near ? state.selection.constructor.near(tr.doc.resolve(end + 1)) : tr.selection);
    view.dispatch(shut ? tr : tr.scrollIntoView());
  }
  function dropNode(id) {
    const ed = ctx.handle()?.editor; if (!ed) return;
    let at = -1, size = 0;
    ed.view.state.doc.descendants((n, pos) => { if (at < 0 && n.type.name === 'record_embed' && n.attrs.kind === WORKOUT && n.attrs.id === id) { at = pos; size = n.nodeSize; } return at < 0; });
    if (at >= 0) ed.view.dispatch(ed.view.state.tr.delete(at, at + size));
  }
  host.addEventListener('submit', e => { e.preventDefault(); void submit(); });
  host.addEventListener('keydown', e => { if (e.key === 'Escape' && form && !e.isComposing) { e.preventDefault(); e.stopPropagation(); closeForm(); } });
  host.addEventListener('change', e => { if (form && e.target.matches('[data-hs="name"]')) { keep(); if (!!lastTime(all(), form.name, day) !== !!host.querySelector('[data-hs-last]')) { const to = e.target; setTimeout(() => { if (form && !form.busy && document.activeElement !== to && !host.contains(document.activeElement)) paint(); }, 0); } } });
  host.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.matches('[data-hs-new]')) { openForm(); return; }
    if (!form || b.type === 'submit') return;
    keep(); form.error = '';
    const i = +b.closest('[data-hs-row]')?.dataset.hsRow;
    if (b.matches('[data-hs-name]')) { form.name = b.dataset.hsName; paint('[data-hs-row="0"] [data-hs="kg"]'); }
    else if (b.matches('[data-hs-last]')) { form.rows = lastTime(all(), form.name, day).map(rowOf); paint(); }
    else if (b.matches('[data-hs-body]')) { form.rows[i].body = !form.rows[i].body; paint(`[data-hs-row="${i}"] [data-hs="${form.rows[i].body ? 'reps' : 'kg'}"]`); }
    else if (b.matches('[data-hs-add]')) { form.rows.push({...form.rows.at(-1)}); paint(`[data-hs-row="${form.rows.length - 1}"] [data-hs="reps"]`); }
    else if (b.matches('[data-hs-del]')) { form.rows.splice(i, 1); paint(); }
    else if (b.matches('[data-hs-cancel]')) closeForm();
    else if (b.matches('[data-hs-drop]')) { const id = form.id; closeForm(); dropNode(id); }
  });
  paint();

  // ---- 창을 닫은 뒤: 글에서 빠진 운동의 기록 줄을 휴지통으로 ----
  async function trash(ids, {quiet = false} = {}) {
    const gone = ids.filter(id => rows.has(id)); if (!gone.length) return [];
    const done = [];
    for (const id of gone) { try { await trashEntry(id, rt); rows.delete(id); ctx.drop(id); done.push(id); } catch { /* 남은 줄은 창 아래에 그대로 보인다 */ } }
    if (done.length < gone.length) notify('뺀 운동 기록을 삭제하지 못했어요.', {error: true, record: false});
    else if (!quiet) notify(`운동 ${done.length}개를 휴지통으로 옮겼어요.`, {deleted: true, label: '운동 삭제', undo: () => restore(done)});
    return done;
  }
  async function restore(ids) { for (const id of ids) { const row = await restoreEntry(id, rt); rows.set(row.id, row); ctx.put(row); } return {silent: true}; }
  return {load, finish, resend, unsent, get cut() { return cut; }, made, host, nodeView, dataOf, dayRows: () => all().filter(e => e.day === day), trash, restore, closeForm};
}
